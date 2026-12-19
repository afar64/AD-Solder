using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace ADSolder;

internal static class Program
{
    [STAThread]
    static int Main(string[] args)
    {
        ApplicationConfiguration.Initialize();
        Console.OutputEncoding = Encoding.UTF8;
        Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
        bool test = args.FirstOrDefault() == "--smoke";
        if (test) args = args[1..];
        if (args.FirstOrDefault() == "--ad-tab")
        {
            try
            {
                string? selection = null;
                if (args.Length > 3 && Regex.IsMatch(args[^1], @"^--(uid|ref)=[a-zA-Z0-9_+.\-]{1,128}$"))
                {
                    selection = args[^1][2..];
                    args = args[..^1];
                }
                if (args.Length is not (3 or 4) || !nint.TryParse(args[1], out var handle))
                    throw new ArgumentException("请从 AD 的 RunSolder 进入焊接助手。");
                return new AdDocument(handle).Run(args[2], args.ElementAtOrDefault(3), selection, test);
            }
            catch (Exception e)
            {
                Console.Error.WriteLine(e.Message);
                if (!test) MessageBox.Show(e.Message, "焊点", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return 1;
            }
        }
        using var window = new Workbench(args.LastOrDefault(), test);
        Application.Run(window);
        return window.ExitStatus;
    }
}

internal static class ProjectFiles
{
    // Only design sources declared by a [DocumentN] section. Do not execute
    // output jobs or follow project references to network or parent folders.
    public static IReadOnlyList<string> Load(string path)
    {
        if (!Path.IsPathFullyQualified(path) || path.StartsWith(@"\\"))
            throw new IOException("请选择本地文件。");
        var full = Path.GetFullPath(path);
        var root = Path.GetDirectoryName(full)!;
        var files = new List<string> { full };
        var extension = Path.GetExtension(full).ToLowerInvariant();
        if (extension is not ".prjpcb" and not ".pcbdoc")
            throw new IOException("请选择 .PrjPcb 或 .PcbDoc 文件。");
        if (!File.Exists(full)) throw new FileNotFoundException("未找到工程文件。");
        if (extension == ".prjpcb")
        {
            if (new FileInfo(full).Length > 8388608) throw new IOException("项目配置文件过大。");
            string text;
            try { text = File.ReadAllText(full, new UTF8Encoding(false, true)); }
            catch (DecoderFallbackException) { text = File.ReadAllText(full, Encoding.GetEncoding(936)); }
            bool active = false;
            foreach (var line in text.Split('\n').Select(s => s.Trim()))
            {
                if (line.StartsWith('[')) active = Regex.IsMatch(line, @"^\[Document\d+\]$",RegexOptions.IgnoreCase);
                if (!active) continue;
                var match = Regex.Match(line, @"^DocumentPath\s*=\s*(.+)", RegexOptions.IgnoreCase);
                if (!match.Success) continue;
                var relative = match.Groups[1].Value.Trim().Trim('"');
                if (!Regex.IsMatch(relative, @"\.(SchDoc|PcbDoc)$", RegexOptions.IgnoreCase)) continue;
                if (Path.IsPathRooted(relative) || relative.Contains(':')) continue;
                var source = Path.GetFullPath(relative, root);
                var rel = Path.GetRelativePath(root,source);
                if (rel.StartsWith(@"..\") || Path.IsPathRooted(rel)) continue;
                var cursor = root;
                foreach (var component in rel.Split(Path.DirectorySeparatorChar))
                {
                    cursor = Path.Combine(cursor,component);
                    if (!Path.Exists(cursor)) break;
                    if (File.GetAttributes(cursor).HasFlag(FileAttributes.ReparsePoint))
                        throw new IOException("工程包含目录联接或符号链接，请改用离线页手动选择设计文件。");
                }
                if (File.Exists(source) && !files.Contains(source, StringComparer.OrdinalIgnoreCase)) files.Add(source);
            }
        }
        if (!files.Any(f => f.EndsWith(".PcbDoc", StringComparison.OrdinalIgnoreCase)))
            throw new IOException("在工程目录内没有找到板卡。请检查 DocumentPath 或在离线页多选源文件。");
        if (files.Sum(f=>new FileInfo(f).Length) > 300L*1024*1024) throw new IOException("输入文件总大小超过 300 MB。");
        return files;
    }
}

internal sealed class Workbench : Form
{
    readonly WebView2 web = new() { Dock = DockStyle.Fill, AllowExternalDrop = false };
    readonly bool smoke;
    string? source;
    readonly AdDocument? document;
    string? pcb;
    string? selection;
    readonly string html = Path.Combine(AppContext.BaseDirectory, "AD-Solder.html");
    readonly System.Windows.Forms.Timer timeout = new() { Interval = 150000 };
    StepService? step;
    bool sending;
    bool failedView;
    public int ExitStatus { get; private set; }

    // Create as a WS_CHILD from the start, including on any handle recreation.
    // An embedded request must never open a separate top-level workbench.
    protected override CreateParams CreateParams
    {
        get
        {
            var cp = base.CreateParams;
            if (document != null)
            {
                cp.Parent = document.Handle;
                cp.Style = 0x40000000 | 0x04000000 | 0x02000000; // child, clip siblings and children
                cp.ExStyle = 0;
            }
            return cp;
        }
    }

    public Workbench(string? source, bool smoke, AdDocument? document = null, string? pcb = null, string? selection = null)
    {
        this.smoke = smoke;
        this.source = source;
        this.document = document;
        this.pcb = pcb;
        this.selection = selection;
        Text = "焊点 · AD 焊接助手";
        if (document != null)
        {
            TopLevel = false;
            ShowInTaskbar = false;
            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.Manual;
            Bounds = new Rectangle(0, 0, 1, 1);
        }
        else
        {
            Size = new Size(1550,950);
            MinimumSize = new Size(990,670);
            StartPosition = FormStartPosition.CenterScreen;
            WindowState = FormWindowState.Maximized;
        }
        Controls.Add(web);
        if (smoke)
        {
            ExitStatus = 2;
            ShowInTaskbar = false;
            if (document == null) Opacity = 0;
            WindowState = FormWindowState.Normal;
            timeout.Tick += (_,_) => Failed("WebView2 载入超时");
            timeout.Start();
        }
        Shown += async (_,_) => {
            try { await Initialize(); }
            catch (Exception e) { ShowError(e.Message); }
        };
        FormClosed += (_,_) => { timeout.Dispose(); StopConversion(); };
    }

    public void SetDocumentVisible(bool visible)
    {
        if (failedView) return;
        if (web.Visible != visible) web.Visible = visible;
    }

    void StopConversion()
    {
        step?.Dispose();
        step = null;
    }

    void ShowError(string reason)
    {
        if (IsDisposed || Disposing || failedView) return;
        if (smoke) { Finish(1, reason); return; }
        // A dialog owned by an embedded child would disable the entire AD
        // editor. Report failures in this tab and keep other documents usable.
        StopConversion();
        failedView = true;
        web.Visible = false;
        var message = new Label {
            Dock = DockStyle.Fill, BackColor = Color.FromArgb(21,38,58), ForeColor = Color.White,
            TextAlign = ContentAlignment.MiddleCenter, Padding = new Padding(24),
            Text = reason + Environment.NewLine + (document != null
                ? "可继续使用其他文档。请关闭此标签，激活 PCB 后重新运行 Run-AD24.cmd。"
                : "请重新打开焊接助手。")
        };
        Controls.Add(message);
        message.BringToFront();
    }

    async Task Initialize()
    {
        if (!File.Exists(html)) throw new IOException("缺少随附的 AD-Solder.html。请将程序和资源放在同一目录。");
        var profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "ADSolder", smoke ? "Verification" : "WebView");
        var env = await CoreWebView2Environment.CreateAsync(null, profile);
        if (IsDisposed || Disposing) return;
        await web.EnsureCoreWebView2Async(env);
        var core=web.CoreWebView2;
        var url=new Uri(html).AbsoluteUri;
        await core.AddScriptToExecuteOnDocumentCreatedAsync("window.isolateStep = true");
        if (source != null)
            await core.AddScriptToExecuteOnDocumentCreatedAsync("window.loadingDesign = true");
        core.Settings.AreDefaultContextMenusEnabled = false;
        core.Settings.IsStatusBarEnabled = false;
        core.Settings.AreHostObjectsAllowed = false;
        core.NewWindowRequested += (_,e) => e.Handled = true;
        core.NavigationStarting += (_,e) => e.Cancel = !string.Equals(e.Uri,url,StringComparison.OrdinalIgnoreCase);
        core.PermissionRequested += (_,e) => e.State = CoreWebView2PermissionState.Deny;
        bool recovered = false;
        core.ProcessFailed += (_,e) => {
            if (IsDisposed || Disposing) return;
            if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited)
                StopConversion();
            if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited && !recovered && !smoke)
            {
                recovered = true;
                core.Reload();
                return;
            }
            if (e.ProcessFailedKind is CoreWebView2ProcessFailedKind.BrowserProcessExited or CoreWebView2ProcessFailedKind.RenderProcessExited)
            {
                string reason = $"WebView2 进程退出 ({e.ProcessFailedKind}, {e.Reason}, {e.ExitCode})，请重新运行助手。";
                ShowError(reason);
            }
        };
        core.WebMessageReceived += async (sender,e) => {
            if (!string.Equals(e.Source,url,StringComparison.OrdinalIgnoreCase)) return;
            var cmd=e.TryGetWebMessageAsString();
            if (cmd == "end-step") { StopConversion(); return; }
            if (cmd.StartsWith("step:", StringComparison.Ordinal))
            {
                var end = cmd.IndexOf('\n');
                if (end is < 6 or > 18 || !int.TryParse(cmd.AsSpan(5, end - 5), out _)) return;
                var prefix = cmd[..(end + 1)];
                var service = step ??= new StepService(Handle, url, profile + "-STEP");
                string reply;
                try { reply = await service.ConvertAsync(cmd); }
                catch (Exception ex)
                {
                    if (smoke) Console.Error.WriteLine(ex.Message);
                    reply = prefix;
                }
                if (step == service && !IsDisposed && !Disposing)
                    core.PostWebMessageAsString(reply.StartsWith(prefix, StringComparison.Ordinal) ? reply : prefix);
                return;
            }
            if (cmd=="ready" && source!=null) await Open(source, pcb, selection);
            if (cmd=="open" && !smoke && !sending)
            {
                using var file = new OpenFileDialog { Filter = "AD 工程或板卡|*.PrjPcb;*.PcbDoc", CheckFileExists=true };
                if (file.ShowDialog(this)==DialogResult.OK) await Open(file.FileName);
            }
            if (cmd.StartsWith('{'))
            {
                using var json=JsonDocument.Parse(cmd);
                var result=json.RootElement;
                Text = "焊点 · " + result.GetProperty("title").GetString();
                if(smoke)
                {
                    var ok=result.GetProperty("loaded").GetBoolean() && result.GetProperty("parts").GetInt32()>0;
                    if(source!.EndsWith(".PrjPcb",StringComparison.OrdinalIgnoreCase))
                        ok &= result.GetProperty("matched").GetInt32()>0;
                    try
                    {
                        if (ok) await VerifyDrag(core);
                        Finish(ok?0:3,cmd);
                    }
                    catch (Exception ex) { Finish(4, cmd + Environment.NewLine + ex.Message); }
                }
            }
        };
        core.Navigate(url);
    }

    // Exercise the rendered WebView, without moving the Windows pointer.
    static async Task VerifyDrag(CoreWebView2 core)
    {
        async Task<int> Angle() => int.Parse(await core.ExecuteScriptAsync(
            "parseInt(document.getElementById('inclination').textContent,10)"));
        var rect = JsonSerializer.Deserialize<double[]>(await core.ExecuteScriptAsync("""
            (() => {
              const r = document.getElementById('scene').getBoundingClientRect()
              return [r.left + r.width/2, r.top + r.height/2, Math.min(r.width, r.height)]
            })()
            """))!;
        var before = await Angle();
        if (rect[2] < 100 || before is < 10 or > 85) throw new IOException("未显示 3D 斜视图。");
        Task Mouse(string type, double dx) => core.CallDevToolsProtocolMethodAsync(
            "Input.dispatchMouseEvent", JsonSerializer.Serialize(new {
                type, x = rect[0] + rect[2] * dx, y = rect[1], button = "left",
                buttons = type == "mouseReleased" ? 0 : 1, clickCount = 1
            }));
        await Mouse("mousePressed", -0.375);
        await Mouse("mouseMoved", 0);
        await Mouse("mouseMoved", 0.375);
        await Mouse("mouseReleased", 0.375);
        for (int i = 0; i < 30; i++)
        {
            await Task.Delay(65);
            var after = await Angle();
            if (Math.Abs(after + before - 180) <= 2 && after > 90)
            {
                Console.Out.WriteLine($"WebView2 3D drag: {before} -> {after} degrees");
                return;
            }
        }
        throw new IOException($"3D 翻面验证失败。拖动前 {before}°，拖动后 {await Angle()}°。");
    }

    async Task Open(string path, string? preferred = null, string? focus = null)
    {
        if (sending) return;
        sending=true;
        try
        {
            var files=ProjectFiles.Load(Path.GetFullPath(path));
            if (preferred != null && (!preferred.EndsWith(".PcbDoc", StringComparison.OrdinalIgnoreCase)
                || !files.Contains(preferred, StringComparer.OrdinalIgnoreCase)))
                throw new IOException("当前板卡不在工程可读取的文档中，未自动改用其他 PCB。请打开正确的工程。");
            source = path;
            pcb = preferred;
            selection = focus;
            var root=Path.GetDirectoryName(files[0])!;
            var core=web.CoreWebView2;
            core.PostWebMessageAsJson("{\"start\":true}");
            foreach (var f in files)
            {
                if (preferred != null && f.EndsWith(".PcbDoc", StringComparison.OrdinalIgnoreCase)
                    && !f.Equals(preferred, StringComparison.OrdinalIgnoreCase)) continue;
                var data=await File.ReadAllBytesAsync(f);
                if (IsDisposed || Disposing) return;
                var message=new {name=Path.GetFileName(f),relative=Path.GetRelativePath(root,f),bytes=Convert.ToBase64String(data)};
                core.PostWebMessageAsJson(JsonSerializer.Serialize(message));
            }
            core.PostWebMessageAsJson(JsonSerializer.Serialize(new { end = true, focus }));
        }
        catch(Exception e){Failed(e.Message);}
        finally{sending=false;}
    }
    void Failed(string reason)
    {
        if (IsDisposed || Disposing) return;
        if(smoke)Finish(1,reason);
        else if (web.CoreWebView2 is { } core)
            core.PostWebMessageAsJson(JsonSerializer.Serialize(new { error = reason }));
        else ShowError(reason);
    }
    void Finish(int code,string result)
    {
        if(!smoke||IsDisposed)return;
        timeout.Stop();
        ExitStatus=code;
        Console.Out.WriteLine(result);
        BeginInvoke(Close);
    }
}
