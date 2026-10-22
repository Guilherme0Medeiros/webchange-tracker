using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace WebChangeRadar.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddDemoSessions : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "DemoRevision",
                table: "Monitors",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "DemoExpiresAt",
                table: "AspNetUsers",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_AspNetUsers_DemoExpiresAt",
                table: "AspNetUsers",
                column: "DemoExpiresAt");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_AspNetUsers_DemoExpiresAt",
                table: "AspNetUsers");

            migrationBuilder.DropColumn(
                name: "DemoRevision",
                table: "Monitors");

            migrationBuilder.DropColumn(
                name: "DemoExpiresAt",
                table: "AspNetUsers");
        }
    }
}
