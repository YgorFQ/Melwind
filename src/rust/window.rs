use super::{Catalog, Player};
use anyhow::{anyhow, Result};
use std::time::{Duration, Instant};
use windows::{
    core::BOOL,
    Win32::{
        Foundation::{HMODULE, HWND},
        Graphics::{
            Direct3D::*,
            Direct3D11::*,
            Dxgi::{Common::*, *},
        },
    },
};
use winit::{
    application::ApplicationHandler,
    dpi::LogicalSize,
    event::WindowEvent,
    event_loop::{ActiveEventLoop, ControlFlow, EventLoop},
    raw_window_handle::{HasWindowHandle, RawWindowHandle},
    window::{Window, WindowId},
};

struct Desktop {
    device: ID3D11Device,
    commands: ID3D11DeviceContext,
    swap: IDXGISwapChain,
    renderer: egui_directx11::Renderer,
    input: egui_winit::State,
    app: Player,
    window: Window,
    deadline: Option<Instant>,
}

impl Desktop {
    /// Create one Windows swap chain, using software Direct3D when no GPU is available.
    fn create(
        window: Window,
        ctx: egui::Context,
        catalog: Catalog,
        benchmark: bool,
    ) -> Result<Self> {
        let RawWindowHandle::Win32(handle) = window.window_handle()?.as_raw() else {
            return Err(anyhow!("Janela incompatível"));
        };
        let config = DXGI_SWAP_CHAIN_DESC {
            BufferDesc: DXGI_MODE_DESC {
                Format: DXGI_FORMAT_R8G8B8A8_UNORM_SRGB,
                ..Default::default()
            },
            SampleDesc: DXGI_SAMPLE_DESC {
                Count: 1,
                Quality: 0,
            },
            BufferUsage: DXGI_USAGE_RENDER_TARGET_OUTPUT,
            BufferCount: 1,
            OutputWindow: HWND(handle.hwnd.get() as _),
            Windowed: BOOL(1),
            SwapEffect: DXGI_SWAP_EFFECT_DISCARD,
            ..Default::default()
        };
        let (mut device, mut commands, mut swap) = (None, None, None);
        // The window owns the HWND for the entire lifetime of these COM objects.
        let mut open = |driver| unsafe {
            D3D11CreateDeviceAndSwapChain(
                None,
                driver,
                HMODULE::default(),
                D3D11_CREATE_DEVICE_FLAG(0),
                Some(&[D3D_FEATURE_LEVEL_11_0]),
                D3D11_SDK_VERSION,
                Some(&config),
                Some(&mut swap),
                Some(&mut device),
                None,
                Some(&mut commands),
            )
        };
        open(D3D_DRIVER_TYPE_HARDWARE).or_else(|_| open(D3D_DRIVER_TYPE_WARP))?;
        let device = device.unwrap();
        let renderer = egui_directx11::Renderer::new(&device)?;
        let input = egui_winit::State::new(
            ctx.clone(),
            ctx.viewport_id(),
            &window,
            Some(window.scale_factor() as f32),
            window.theme(),
            None,
        );
        let app = Player::new(catalog, &ctx, benchmark);
        Ok(Self {
            device,
            commands: commands.unwrap(),
            swap: swap.unwrap(),
            renderer,
            input,
            app,
            window,
            deadline: None,
        })
    }

    /// Render on demand and schedule the next update requested by egui or playback.
    fn draw(&mut self, events: &ActiveEventLoop) -> Result<()> {
        let ctx = self.input.egui_ctx().clone();
        let input = self.input.take_egui_input(&self.window);
        let output = ctx.run(input, |ctx| self.app.update(ctx));
        let (frame, platform, viewports) = egui_directx11::split_output(output);
        let root = &viewports[&egui::ViewportId::ROOT];
        if root
            .commands
            .iter()
            .any(|c| matches!(c, egui::ViewportCommand::Close))
        {
            events.exit();
            return Ok(());
        }
        self.deadline = Instant::now().checked_add(root.repaint_delay);
        self.input.handle_platform_output(&self.window, platform);
        // Release the view after presenting so that ResizeBuffers has no outstanding references.
        let mut target = None;
        unsafe {
            let buffer: ID3D11Texture2D = self.swap.GetBuffer(0)?;
            self.device
                .CreateRenderTargetView(&buffer, None, Some(&mut target))?;
        }
        let target = target.unwrap();
        self.renderer.render(
            &self.commands,
            &target,
            &ctx,
            frame,
            self.window.scale_factor() as f32,
        )?;
        unsafe {
            self.commands.OMSetRenderTargets(None, None);
            self.swap.Present(1, DXGI_PRESENT(0)).ok()?;
        }
        Ok(())
    }

    /// Forward input and resize only when the window has drawable dimensions.
    fn event(&mut self, events: &ActiveEventLoop, event: WindowEvent) -> Result<()> {
        let response = self.input.on_window_event(&self.window, &event);
        match event {
            WindowEvent::CloseRequested => events.exit(),
            WindowEvent::Resized(size) if size.width != 0 && size.height != 0 => {
                unsafe {
                    self.swap.ResizeBuffers(
                        1,
                        size.width,
                        size.height,
                        DXGI_FORMAT_UNKNOWN,
                        DXGI_SWAP_CHAIN_FLAG(0),
                    )?;
                }
                self.window.request_redraw();
            }
            WindowEvent::RedrawRequested if self.window.is_minimized() != Some(true) => {
                self.draw(events)?
            }
            _ if response.repaint => self.window.request_redraw(),
            _ => {}
        }
        Ok(())
    }
}

struct Session {
    launch: Option<(egui::Context, Catalog, bool)>,
    desktop: Option<Desktop>,
    error: Option<anyhow::Error>,
}
impl ApplicationHandler for Session {
    /// Initialize the desktop once when Windows makes the session available.
    fn resumed(&mut self, events: &ActiveEventLoop) {
        let Some((ctx, catalog, benchmark)) = self.launch.take() else {
            return;
        };
        let attrs = Window::default_attributes()
            .with_title("Melwind")
            .with_inner_size(LogicalSize::new(1260., 800.))
            .with_min_inner_size(LogicalSize::new(810., 570.));
        match events
            .create_window(attrs)
            .map_err(anyhow::Error::from)
            .and_then(|w| Desktop::create(w, ctx, catalog, benchmark))
        {
            Ok(desktop) => {
                desktop.window.request_redraw();
                self.desktop = Some(desktop);
            }
            Err(e) => {
                self.error = Some(e);
                events.exit();
            }
        }
    }
    /// Forward events from the main window and surface renderer errors on exit.
    fn window_event(&mut self, events: &ActiveEventLoop, _: WindowId, event: WindowEvent) {
        if let Some(desktop) = &mut self.desktop {
            if let Err(e) = desktop.event(events, event) {
                self.error = Some(e);
                events.exit();
            }
        }
    }
    /// Wake up the window after an asynchronous job or image finishes.
    fn user_event(&mut self, _: &ActiveEventLoop, _: ()) {
        if let Some(desktop) = &self.desktop {
            desktop.window.request_redraw();
        }
    }
    /// Sleep until input or the next required frame, including minimized playback.
    fn about_to_wait(&mut self, events: &ActiveEventLoop) {
        let Some(d) = &mut self.desktop else { return };
        // While minimized, handle end-of-track and completed jobs without painting frames.
        if d.window.is_minimized() == Some(true)
            && d.deadline.is_none()
            && (d.app.current.is_some() || d.app.task.is_some())
        {
            d.deadline = Some(Instant::now());
        }
        if d.deadline.is_some_and(|t| t <= Instant::now()) {
            d.deadline = None;
            if d.window.is_minimized() == Some(true) {
                if let Err(e) = d.app.poll(d.input.egui_ctx()) {
                    d.app.error = e.to_string();
                }
                d.deadline = Some(Instant::now() + Duration::from_millis(200));
            } else {
                d.window.request_redraw();
            }
        }
        events.set_control_flow(d.deadline.map_or(ControlFlow::Wait, ControlFlow::WaitUntil));
    }
}

/// Bind worker wakeups to the single UI thread. Timed repaints use the viewport deadline.
pub fn run(catalog: Catalog, benchmark: bool) -> Result<()> {
    let events = EventLoop::new()?;
    let proxy = events.create_proxy();
    let ctx = egui::Context::default();
    ctx.set_request_repaint_callback(move |request| {
        if request.delay.is_zero() {
            let _ = proxy.send_event(());
        }
    });
    let mut session = Session {
        launch: Some((ctx, catalog, benchmark)),
        desktop: None,
        error: None,
    };
    events.run_app(&mut session)?;
    if let Some(e) = session.error {
        return Err(e);
    }
    Ok(())
}
