//! `calipers-render`: the look instrument on its own, drawn in this process.
//!
//!     calipers-render SCENE OUT.png [flags]
//!     calipers-render SCENE --jobs FILE|- [flags]
//!     calipers-render SCENE --list
//!     calipers-render --twin OUT LEFT RIGHT
//!
//! Prints each picture's lines, or with `--json` the whole report.

use anyhow::{Context, Result};
use calipers_render::cli::{self, RenderArgs};
use clap::Parser;
use std::path::PathBuf;
use std::process::ExitCode;
use std::sync::Arc;

#[derive(Parser)]
#[command(name = "calipers-render", about = "Draw a CAD export: labelled frames, x-ray, sections and picks.")]
struct Args {
    /// The scene file: .mesh, .step.mesh, .glb, .gltf, .stl, .3mf, .obj (or .step once read).
    #[arg(value_name = "SCENE", required_unless_present = "twin")]
    scene: Option<PathBuf>,
    #[command(flatten)]
    render: RenderArgs,
    /// The whole report as JSON instead of its lines.
    #[arg(long)]
    json: bool,
}

fn main() -> ExitCode {
    match run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("calipers-render: {e:#}");
            ExitCode::FAILURE
        }
    }
}

fn run() -> Result<()> {
    let mut args = Args::parse();
    let report = if !args.render.twin.is_empty() {
        let [out, left, right] = [0, 1, 2].map(|i| args.render.twin[i].clone());
        calipers_render::twin(&out, &left, &right)?
    } else {
        let path = args.scene.clone().context("name the scene file")?;
        let scene = calipers_io::load(&path, &calipers_io::LoadOptions::default())?;
        if args.render.title.is_none() {
            args.render.title = path.file_name().map(|n| n.to_string_lossy().into_owned());
        }
        cli::run(&Arc::new(scene), &args.render)?
    };
    if args.json {
        println!("{}", serde_json::to_string_pretty(&report)?);
    } else {
        for line in report["text"].as_array().into_iter().flatten() {
            println!("{}", line.as_str().unwrap_or_default());
        }
    }
    Ok(())
}
