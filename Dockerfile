FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY backend/src/WebChangeRadar.Api/WebChangeRadar.Api.csproj backend/src/WebChangeRadar.Api/
RUN dotnet restore backend/src/WebChangeRadar.Api/WebChangeRadar.Api.csproj
COPY backend/src/WebChangeRadar.Api/ backend/src/WebChangeRadar.Api/
RUN dotnet publish backend/src/WebChangeRadar.Api/WebChangeRadar.Api.csproj \
    --configuration Release --no-restore --output /out /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:10.0.16 AS runtime
WORKDIR /app
COPY --from=build /out/ ./
ENV ASPNETCORE_ENVIRONMENT=Production
USER $APP_UID
EXPOSE 10000
ENTRYPOINT ["sh", "-c", "exec dotnet WebChangeRadar.Api.dll --urls http://0.0.0.0:${PORT:-10000}"]
