use std::process::Command;

fn main() {
    // Build metadata shown in Settings → About. CI sets these; local builds
    // fall back to build 0 and the current git commit.
    let build = std::env::var("EASELKEEP_BUILD_NUMBER")
        .ok()
        .filter(|b| !b.trim().is_empty())
        .unwrap_or_else(|| "0".into());
    let commit = std::env::var("EASELKEEP_COMMIT")
        .ok()
        .or_else(|| std::env::var("GITHUB_SHA").ok())
        .or_else(|| {
            Command::new("git")
                .args(["rev-parse", "HEAD"])
                .output()
                .ok()
                .filter(|o| o.status.success())
                .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        })
        .unwrap_or_else(|| "unknown".into());
    let short: String = commit.chars().take(7).collect();
    println!("cargo:rustc-env=EASELKEEP_BUILD_NUMBER={build}");
    println!("cargo:rustc-env=EASELKEEP_COMMIT={short}");
    println!("cargo:rerun-if-env-changed=EASELKEEP_BUILD_NUMBER");
    println!("cargo:rerun-if-env-changed=EASELKEEP_COMMIT");
    println!("cargo:rerun-if-env-changed=GITHUB_SHA");
    tauri_build::build()
}
