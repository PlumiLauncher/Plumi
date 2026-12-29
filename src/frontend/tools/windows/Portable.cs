// Windows single-file preview. The embedded, versioned runtime is separate
// from the user's library. The only child is the packaged desktop application.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("Plumi")]
[assembly: AssemblyProduct("Plumi")]
[assembly: AssemblyDescription("Plumi • Windows x64 Preview")]
[assembly: AssemblyCopyright("Copyright © 2026 Plumi")]
[assembly: AssemblyVersion("0.2.1.0")]
[assembly: AssemblyFileVersion("0.2.1.0")]

internal static class Portable
{
    private static readonly string[] Required = {
        "Plumi.exe", "host.exe", "Microsoft.Web.WebView2.Core.dll",
        "Microsoft.Web.WebView2.Wpf.dll", "WebView2Loader.dll",
        "dist/index.html", "NOTICE.txt", "LICENSE"
    };

    private static byte[] Hash(Stream stream)
    {
        using (var sha = SHA256.Create()) return sha.ComputeHash(stream);
    }

    private static bool Linked(string path)
    {
        return (File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0;
    }

    private static void EnsureDirectory(string path)
    {
        Directory.CreateDirectory(path);
        if (Linked(path)) throw new IOException("Plumi needs a local runtime directory.");
    }

    // Check the entire directory, including unexpected side-by-side libraries.
    // A missing, partial or altered runtime is left alone and never executed.
    private static bool Matches(string dir, Dictionary<string, byte[]> manifest)
    {
        if (!Directory.Exists(dir) || Linked(dir)) return false;
        int count = 0;
        foreach (var sub in new[] { "", "dist", "dist/assets" })
        {
            var location = Path.Combine(dir, sub);
            if (!Directory.Exists(location) || Linked(location)) return false;
            foreach (string path in Directory.EnumerateFileSystemEntries(location))
            {
                if (Linked(path)) return false;
                string name = (sub == "" ? "" : sub + "/") + Path.GetFileName(path);
                if (Directory.Exists(path))
                {
                    if (name != "dist" && name != "dist/assets") return false;
                    continue;
                }
                byte[] expected;
                if (!manifest.TryGetValue(name, out expected)) return false;
                using (var file = File.OpenRead(path))
                    if (!Hash(file).SequenceEqual(expected)) return false;
                count++;
            }
        }
        return count == manifest.Count;
    }

    private static string Prepare(string home)
    {
        EnsureDirectory(home);
        var cache = Path.Combine(home, "runtime");
        EnsureDirectory(cache);
        using (var source = Assembly.GetExecutingAssembly().GetManifestResourceStream("Plumi.Runtime"))
        {
            if (source == null) throw new InvalidDataException("Missing Plumi runtime.");
            string id = BitConverter.ToString(Hash(source), 0, 12).Replace("-", "");
            source.Position = 0;
            using (var archive = new ZipArchive(source, ZipArchiveMode.Read))
            {
                var manifest = new Dictionary<string, byte[]>(StringComparer.OrdinalIgnoreCase);
                foreach (var entry in archive.Entries)
                {
                    if (!Required.Contains(entry.FullName) &&
                        !Regex.IsMatch(entry.FullName, @"\Adist/assets/[A-Za-z0-9_-]+\.(js|css|png|woff2|webp|svg)\z"))
                        throw new InvalidDataException("Invalid Plumi runtime component.");
                    using (var stream = entry.Open()) manifest.Add(entry.FullName, Hash(stream));
                }
                if (!Required.All(manifest.ContainsKey))
                    throw new InvalidDataException("Incomplete Plumi runtime.");

                // The per-session lock prevents two first launches from racing.
                using (var gate = new Mutex(false, @"Local\PlumiRuntime-" + id))
                {
                    try
                    {
                        if (!gate.WaitOne(TimeSpan.FromSeconds(20)))
                            throw new TimeoutException("Plumi is still preparing the desktop files. Try again shortly.");
                    }
                    catch (AbandonedMutexException) { /* Recheck all files after an interrupted launch. */ }
                    try
                    {
                        for (int attempt = 0; attempt < 12; attempt++)
                        {
                            string folder = Path.Combine(cache, id + (attempt == 0 ? "" : "-" + attempt));
                            if (Directory.Exists(folder))
                            {
                                if (Matches(folder, manifest)) return folder;
                                continue;
                            }
                            if (File.Exists(folder)) continue;
                            EnsureDirectory(folder);
                            EnsureDirectory(Path.Combine(folder, "dist"));
                            EnsureDirectory(Path.Combine(folder, "dist", "assets"));
                            foreach (var entry in archive.Entries)
                            {
                                using (var input = entry.Open())
                                using (var output = new FileStream(Path.Combine(folder, entry.FullName),
                                    FileMode.CreateNew, FileAccess.Write, FileShare.None))
                                    input.CopyTo(output);
                            }
                            if (!Matches(folder, manifest))
                                throw new IOException("Plumi could not verify its desktop files.");
                            return folder;
                        }
                        throw new IOException("Close Plumi and check the preview runtime folder at " + cache);
                    }
                    finally { gate.ReleaseMutex(); }
                }
            }
        }
    }

    [STAThread]
    private static int Main(string[] args)
    {
        bool test = args.Length == 1 && args[0] == "--smoke-test";
        string location = AppDomain.CurrentDomain.BaseDirectory;
        try
        {
            string home = test
                ? Path.Combine(location, "test-runtime")
                : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "app.plumi.preview");
            string runtime = Prepare(home);
            string argument = test ? "--smoke-test" : "";
            if (args.Length == 1 && Regex.IsMatch(args[0], @"\A--game=[a-zA-Z0-9._!:\-]{1,256}\z"))
                argument = args[0];

            var start = new ProcessStartInfo(Path.Combine(runtime, "Plumi.exe"), argument)
            {
                WorkingDirectory = runtime,
                UseShellExecute = false
            };
            if (test) start.EnvironmentVariables["PLUMI_SMOKE_OUTPUT"] = home;
            using (var app = Process.Start(start))
            {
                if (app == null) throw new IOException("Could not start Plumi.");
                if (!test) return 0;
                if (!app.WaitForExit(90000)) return 2;
                return app.ExitCode;
            }
        }
        catch (Exception ex)
        {
            if (test) File.WriteAllText(Path.Combine(location, "package-error.txt"), ex.ToString());
            else MessageBox.Show(ex.Message, "Plumi", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }
}
