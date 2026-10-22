// Windows PowerShell 5.1 uses .NET Framework: keep this file compatible with C# 5.
using System;
using System.Collections;
using System.Collections.Concurrent;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using Microsoft.Win32.SafeHandles;

namespace WebChangeRadar.Development
{
    public sealed class LogLine
    {
        public string Service;
        public string Text;
    }

    // The job handle is never inherited. Closing it kills only this session's tree,
    // including npm/Next workers and children whose immediate parent already exited.
    public sealed class ProcessSession : IDisposable
    {
        private SafeFileHandle job;
        private readonly ConcurrentQueue<LogLine> logs = new ConcurrentQueue<LogLine>();
        private int queued;
        private int dropped;
        public volatile bool Cancelled;
        private readonly ConsoleCancelEventHandler cancelHandler;

        public ProcessSession()
        {
            job = CreateJobObject(IntPtr.Zero, null);
            if (job.IsInvalid) throw new Win32Exception();
            var limits = new ExtendedLimits();
            limits.BasicLimitInformation.LimitFlags = 0x2000; // KILL_ON_JOB_CLOSE
            if (!SetInformationJobObject(job, 9, ref limits, (uint)Marshal.SizeOf(limits)))
            {
                job.Dispose();
                throw new Win32Exception();
            }
            cancelHandler = delegate(object sender, ConsoleCancelEventArgs e) { e.Cancel = true; Cancelled = true; };
            Console.CancelKeyPress += cancelHandler;
        }

        public Process Start(string service, string executable, string[] arguments, string directory, IDictionary overrides)
        {
            if (job.IsClosed) throw new ObjectDisposedException("ProcessSession");
            var command = new StringBuilder(Quote(executable));
            foreach (string argument in arguments) command.Append(" ").Append(Quote(argument));
            var environment = new SortedDictionaryIgnoreCase();
            foreach (DictionaryEntry entry in Environment.GetEnvironmentVariables()) environment[(string)entry.Key] = (string)entry.Value;
            foreach (DictionaryEntry entry in overrides)
            {
                if (entry.Value == null) environment.Remove((string)entry.Key);
                else environment[(string)entry.Key] = (string)entry.Value;
            }
            var block = new StringBuilder();
            foreach (DictionaryEntry entry in environment) block.Append(entry.Key).Append('=').Append(entry.Value).Append('\0');
            block.Append('\0');
            IntPtr environmentPointer = Marshal.StringToHGlobalUni(block.ToString());
            var security = new SecurityAttributes { Length = Marshal.SizeOf(typeof(SecurityAttributes)), Inherit = true };
            SafeFileHandle outputRead = null, outputWrite = null, errorRead = null, errorWrite = null, input = null;
            ProcessInformation info = new ProcessInformation();
            bool resumed = false;
            try
            {
                MakePipe(ref security, out outputRead, out outputWrite);
                MakePipe(ref security, out errorRead, out errorWrite);
                input = CreateFile("NUL", 0x80000000, 3, ref security, 3, 0, IntPtr.Zero);
                if (input.IsInvalid) throw new Win32Exception();
                var startup = new StartupInfo { Size = Marshal.SizeOf(typeof(StartupInfo)), Flags = 0x100,
                    Input = input.DangerousGetHandle(), Output = outputWrite.DangerousGetHandle(), Error = errorWrite.DangerousGetHandle() };
                // No application code runs until assignment succeeds: no spawn/assign race.
                if (!CreateProcess(executable, command, IntPtr.Zero, IntPtr.Zero, true,
                    0x08000000 | 0x00000004 | 0x00000400, environmentPointer, directory, ref startup, out info))
                    throw new Win32Exception();
                if (!AssignProcessToJobObject(job, info.Process)) throw new Win32Exception();
                var process = Process.GetProcessById((int)info.ProcessId);
                // Force acquisition before the native handle is released (also for short-lived children).
                var handle = process.Handle;
                ReadLines(service, outputRead); outputRead = null;
                ReadLines(service, errorRead); errorRead = null;
                if (ResumeThread(info.Thread) == UInt32.MaxValue) throw new Win32Exception();
                resumed = true;
                return process;
            }
            finally
            {
                if (!resumed && info.Process != IntPtr.Zero) TerminateProcess(info.Process, 1);
                if (info.Thread != IntPtr.Zero) CloseHandle(info.Thread);
                if (info.Process != IntPtr.Zero) CloseHandle(info.Process);
                if (outputRead != null) outputRead.Dispose();
                if (errorRead != null) errorRead.Dispose();
                if (outputWrite != null) outputWrite.Dispose();
                if (errorWrite != null) errorWrite.Dispose();
                if (input != null) input.Dispose();
                Marshal.FreeHGlobal(environmentPointer);
            }
        }

        private void ReadLines(string service, SafeFileHandle pipe)
        {
            ThreadPool.QueueUserWorkItem(delegate
            {
                using (var stream = new FileStream(pipe, FileAccess.Read))
                using (var reader = new StreamReader(stream, Encoding.UTF8, true))
                {
                    string line;
                    while ((line = reader.ReadLine()) != null)
                    {
                        if (Interlocked.Increment(ref queued) <= 4096) logs.Enqueue(new LogLine { Service = service, Text = line });
                        else { Interlocked.Decrement(ref queued); Interlocked.Increment(ref dropped); }
                    }
                }
            });
        }

        public LogLine TakeLog()
        {
            LogLine line;
            if (logs.TryDequeue(out line)) { Interlocked.Decrement(ref queued); return line; }
            int count = Interlocked.Exchange(ref dropped, 0);
            return count == 0 ? null : new LogLine { Service = "LOG", Text = count + " linhas omitidas: limite da fila de logs atingido." };
        }

        public void Dispose()
        {
            Console.CancelKeyPress -= cancelHandler;
            job.Dispose();
        }

        public static string Quote(string value)
        {
            // CommandLineToArgvW/CRT quoting. No shell, substitution or cmd.exe.
            var result = new StringBuilder("\"");
            int slashes = 0;
            foreach (char c in value)
            {
                if (c == '\\') { slashes++; continue; }
                if (c == '"') result.Append('\\', slashes * 2 + 1).Append(c);
                else result.Append('\\', slashes).Append(c);
                slashes = 0;
            }
            return result.Append('\\', slashes * 2).Append('"').ToString();
        }

        private static void MakePipe(ref SecurityAttributes security, out SafeFileHandle read, out SafeFileHandle write)
        {
            if (!CreatePipe(out read, out write, ref security, 0)) throw new Win32Exception();
            if (!SetHandleInformation(read, 1, 0)) throw new Win32Exception();
        }

        private sealed class SortedDictionaryIgnoreCase : SortedList
        {
            public SortedDictionaryIgnoreCase() : base(StringComparer.OrdinalIgnoreCase) { }
        }

        [StructLayout(LayoutKind.Sequential)] private struct SecurityAttributes { public int Length; public IntPtr Descriptor; [MarshalAs(UnmanagedType.Bool)] public bool Inherit; }
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] private struct StartupInfo
        {
            public int Size; public string Reserved, Desktop, Title;
            public int X, Y, XSize, YSize, XCount, YCount, Fill, Flags;
            public short ShowWindow, ReservedSize; public IntPtr ReservedPointer, Input, Output, Error;
        }
        [StructLayout(LayoutKind.Sequential)] private struct ProcessInformation { public IntPtr Process, Thread; public uint ProcessId, ThreadId; }
        [StructLayout(LayoutKind.Sequential)] private struct BasicLimits
        {
            public long PerProcessTime, PerJobTime; public uint LimitFlags;
            public UIntPtr MinWorkingSet, MaxWorkingSet; public uint ActiveProcessLimit;
            public UIntPtr Affinity; public uint PriorityClass, SchedulingClass;
        }
        [StructLayout(LayoutKind.Sequential)] private struct IoCounters { public ulong ReadOperations, WriteOperations, OtherOperations, ReadBytes, WriteBytes, OtherBytes; }
        [StructLayout(LayoutKind.Sequential)] private struct ExtendedLimits
        {
            public BasicLimits BasicLimitInformation; public IoCounters IoInfo;
            public UIntPtr ProcessMemoryLimit, JobMemoryLimit, PeakProcessMemoryUsed, PeakJobMemoryUsed;
        }
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] private static extern SafeFileHandle CreateJobObject(IntPtr security, string name);
        [DllImport("kernel32.dll", SetLastError = true)] private static extern bool SetInformationJobObject(SafeFileHandle job, int kind, ref ExtendedLimits limits, uint length);
        [DllImport("kernel32.dll", SetLastError = true)] private static extern bool AssignProcessToJobObject(SafeFileHandle job, IntPtr process);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] private static extern bool CreateProcess(string application, StringBuilder command, IntPtr processSecurity, IntPtr threadSecurity, bool inherit, uint flags, IntPtr environment, string directory, ref StartupInfo startup, out ProcessInformation info);
        [DllImport("kernel32.dll", SetLastError = true)] private static extern bool CreatePipe(out SafeFileHandle read, out SafeFileHandle write, ref SecurityAttributes security, uint size);
        [DllImport("kernel32.dll", SetLastError = true)] private static extern bool SetHandleInformation(SafeFileHandle handle, uint mask, uint flags);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] private static extern SafeFileHandle CreateFile(string name, uint access, uint share, ref SecurityAttributes security, uint disposition, uint flags, IntPtr template);
        [DllImport("kernel32.dll", SetLastError = true)] private static extern uint ResumeThread(IntPtr thread);
        [DllImport("kernel32.dll")] private static extern bool TerminateProcess(IntPtr process, uint exitCode);
        [DllImport("kernel32.dll")] private static extern bool CloseHandle(IntPtr handle);
    }
}
