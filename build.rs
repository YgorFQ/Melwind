/// Link the existing Windows audio engine directly into the Rust application.
fn main() {
    for file in [
        "native/audio.cpp",
        "native/audio.h",
        "native/bridge.cpp",
        "native/measure.h",
    ] {
        println!("cargo:rerun-if-changed={file}");
    }
    cc::Build::new()
        .cpp(true)
        .std("c++20")
        .flag("/EHsc")
        .flag("/utf-8")
        .define("NOMINMAX", None)
        .define("WIN32_LEAN_AND_MEAN", None)
        .files(["native/audio.cpp", "native/bridge.cpp"])
        .compile("audio");
    for lib in ["ole32", "mfplat", "mfreadwrite", "mfuuid", "winmm", "psapi"] {
        println!("cargo:rustc-link-lib={lib}");
    }
}
