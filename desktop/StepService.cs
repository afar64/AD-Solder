using Microsoft.Web.WebView2.Core;

namespace ADSolder;

// Keep the computationally heavy WebAssembly worker out of the document's
// renderer. Nothing from a design is written to disk to cross this boundary.
internal sealed class StepService(nint parent, string url, string profile) : IDisposable
{
    CoreWebView2Controller? controller;
    TaskCompletionSource<string>? pending;
    bool disposed;

    static TaskCompletionSource<string> NewReply() =>
        new(TaskCreationOptions.RunContinuationsAsynchronously);

    public async Task<string> ConvertAsync(string request)
    {
        if (disposed || pending != null) throw new IOException("转换器不可用");
        try
        {
            if (controller == null) await Initialize();
            ObjectDisposedException.ThrowIf(disposed, this);
            var reply = pending = NewReply();
            controller!.CoreWebView2.PostWebMessageAsString(request);
            return await reply.Task.WaitAsync(TimeSpan.FromSeconds(30));
        }
        finally { pending = null; }
    }

    async Task Initialize()
    {
        var env = await CoreWebView2Environment.CreateAsync(null, profile);
        ObjectDisposedException.ThrowIf(disposed, this);
        var view = await env.CreateCoreWebView2ControllerAsync(parent);
        if (disposed)
        {
            view.Close();
            throw new ObjectDisposedException(nameof(StepService));
        }
        controller = view;
        controller.IsVisible = false;
        var core = controller.CoreWebView2;
        core.Settings.AreHostObjectsAllowed = false;
        core.Settings.AreDefaultScriptDialogsEnabled = false;
        core.NewWindowRequested += (_,e) => e.Handled = true;
        core.NavigationStarting += (_,e) => e.Cancel = !string.Equals(e.Uri, url, StringComparison.OrdinalIgnoreCase);
        core.PermissionRequested += (_,e) => e.State = CoreWebView2PermissionState.Deny;
        core.ProcessFailed += (_,e) => {
            if (e.ProcessFailedKind is CoreWebView2ProcessFailedKind.BrowserProcessExited
                or CoreWebView2ProcessFailedKind.RenderProcessExited)
                pending?.TrySetException(new IOException($"STEP {e.ProcessFailedKind} ({e.ExitCode})"));
        };
        core.WebMessageReceived += (_,e) => {
            if (string.Equals(e.Source, url, StringComparison.OrdinalIgnoreCase))
                pending?.TrySetResult(e.TryGetWebMessageAsString());
        };
        var ready = pending = NewReply();
        await core.AddScriptToExecuteOnDocumentCreatedAsync("window.solderConversionOnly = true");
        core.Navigate(url);
        if (await ready.Task.WaitAsync(TimeSpan.FromSeconds(12)) != "ready")
            throw new IOException("STEP 转换器没有就绪");
    }

    public void Dispose()
    {
        disposed = true;
        pending?.TrySetCanceled();
        try { controller?.Close(); }
        catch (System.Runtime.InteropServices.COMException) { /* Renderer already exited. */ }
        catch (InvalidOperationException) { /* WebView2 already closed. */ }
        controller = null;
    }
}
