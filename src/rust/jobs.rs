use anyhow::{ensure, Result};
use egui::Context;
use serde_json::Value;
use std::{
    io::Write,
    os::windows::process::CommandExt,
    path::PathBuf,
    process::{Command, Stdio},
    sync::mpsc,
    thread,
};

/// Run the existing importer once, without a shell, keeping file paths on stdin.
fn execute(root: PathBuf, request: Value) -> Result<String> {
    let runtime = std::env::current_exe()?
        .parent()
        .unwrap()
        .join("runtime/node.exe");
    let mut process = Command::new(if runtime.is_file() {
        runtime
    } else {
        PathBuf::from("node.exe")
    })
    .current_dir(root)
    .arg("src/core/jobs.mjs")
    .creation_flags(0x08000000)
    .stdin(Stdio::piped())
    .stdout(Stdio::piped())
    .stderr(Stdio::piped())
    .spawn()?;
    process
        .stdin
        .take()
        .unwrap()
        .write_all(request.to_string().as_bytes())?;
    let output = process.wait_with_output()?;
    let message = String::from_utf8_lossy(&output.stdout).to_string();
    ensure!(
        output.status.success(),
        "{}",
        if message.is_empty() {
            String::from_utf8_lossy(&output.stderr).into_owned()
        } else {
            message
        }
    );
    Ok(message)
}

/// Deliver results on the UI thread, requesting a repaint even if playback is paused.
pub fn launch(root: PathBuf, ctx: Context, request: Value) -> mpsc::Receiver<Result<String>> {
    let (send, recv) = mpsc::channel();
    thread::spawn(move || {
        let _ = send.send(execute(root, request));
        ctx.request_repaint();
    });
    recv
}
