use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{Emitter, Manager};
#[cfg(target_os = "android")]
use tauri_plugin_fs::{FilePath, FsExt};

/// IFC-Dateien, die per Doppelklick oder Startargument übergeben wurden
/// und von der Oberfläche noch nicht abgeholt sind.
#[derive(Default)]
struct AusstehendeDateien(Mutex<Vec<PathBuf>>);

fn ist_ifc(pfad: &std::path::Path) -> bool {
    pfad.extension().is_some_and(|e| e.eq_ignore_ascii_case("ifc"))
}

/// Liefert die noch nicht geöffneten Dateien und leert die Liste.
#[tauri::command]
fn ausstehende_dateien(zustand: tauri::State<'_, AusstehendeDateien>) -> Vec<String> {
    let mut liste = zustand.0.lock().unwrap_or_else(|e| e.into_inner());
    std::mem::take(&mut *liste)
        .into_iter()
        .map(|p| p.to_string_lossy().into_owned())
        .collect()
}

/// Android: Adressen (content://), die das System per „Öffnen mit“ oder „Teilen“ übergeben hat.
/// Solche Adressen tragen oft keine Dateiendung, deshalb darf `lies_ifc` genau diese lesen und keine anderen.
#[cfg(target_os = "android")]
#[derive(Default)]
struct FreigegebeneAdressen(Mutex<Vec<String>>);

/// Liest eine übergebene IFC-Datei. Nur .ifc, damit die Oberfläche keine beliebigen Dateien lesen kann.
#[tauri::command]
fn lies_ifc(app: tauri::AppHandle, pfad: String) -> Result<tauri::ipc::Response, String> {
    #[cfg(target_os = "android")]
    if pfad.starts_with("content://") {
        return lies_android_adresse(&app, &pfad);
    }
    #[cfg(not(target_os = "android"))]
    let _ = &app;
    let pfad = PathBuf::from(pfad);
    if !ist_ifc(&pfad) {
        return Err("Nur .ifc-Dateien können geöffnet werden".into());
    }
    std::fs::read(&pfad)
        .map(tauri::ipc::Response::new)
        .map_err(|e| format!("{}: {e}", pfad.display()))
}

#[cfg(target_os = "android")]
fn lies_android_adresse(app: &tauri::AppHandle, adresse: &str) -> Result<tauri::ipc::Response, String> {
    let freigegeben = app.state::<FreigegebeneAdressen>();
    if !freigegeben.0.lock().unwrap_or_else(|e| e.into_inner()).iter().any(|a| a == adresse) {
        return Err("Diese Datei wurde nicht an die App übergeben".into());
    }
    let url = tauri::Url::parse(adresse).map_err(|e| e.to_string())?;
    app.fs()
        .read(FilePath::Url(url))
        .map(tauri::ipc::Response::new)
        .map_err(|e| format!("{adresse}: {e}"))
}

/// Android meldet „Öffnen mit“ und „Teilen“ als Opened-Ereignis mit content://- oder file://-Adressen.
#[cfg(target_os = "android")]
fn merke_android(app: &tauri::AppHandle, urls: Vec<tauri::Url>) {
    let mut pfade = Vec::new();
    for url in urls {
        match url.scheme() {
            "file" => pfade.extend(url.to_file_path().ok()),
            "content" => {
                let adresse = url.to_string();
                app.state::<FreigegebeneAdressen>().0.lock().unwrap_or_else(|e| e.into_inner()).push(adresse.clone());
                app.state::<AusstehendeDateien>().0.lock().unwrap_or_else(|e| e.into_inner()).push(PathBuf::from(adresse));
                let _ = app.emit("dateien-geoeffnet", ());
            }
            _ => {}
        }
    }
    merke(app, pfade);
}

fn merke(app: &tauri::AppHandle, pfade: Vec<PathBuf>) {
    let pfade: Vec<PathBuf> = pfade.into_iter().filter(|p| ist_ifc(p)).collect();
    if pfade.is_empty() {
        return;
    }
    let zustand = app.state::<AusstehendeDateien>();
    zustand.0.lock().unwrap_or_else(|e| e.into_inner()).extend(pfade);
    // Läuft die Oberfläche schon, holt sie die Dateien nach diesem Signal ab.
    let _ = app.emit("dateien-geoeffnet", ());
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .manage(AusstehendeDateien::default());
    #[cfg(target_os = "android")]
    let builder = builder.manage(FreigegebeneAdressen::default());
    builder
        .invoke_handler(tauri::generate_handler![ausstehende_dateien, lies_ifc])
        .setup(|app| {
            // Windows und Linux übergeben die Datei als Startargument.
            let argumente: Vec<PathBuf> = std::env::args_os().skip(1).map(PathBuf::from).collect();
            merke(app.handle(), argumente);
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("Fehler beim Start der App")
        .run(|app, ereignis| {
            // macOS meldet Doppelklick auf eine zugeordnete Datei als Opened-Ereignis.
            #[cfg(any(target_os = "macos", target_os = "ios"))]
            if let tauri::RunEvent::Opened { urls } = ereignis {
                let pfade = urls.iter().filter_map(|u| u.to_file_path().ok()).collect();
                merke(app, pfade);
            }
            #[cfg(target_os = "android")]
            if let tauri::RunEvent::Opened { urls } = ereignis {
                merke_android(app, urls);
            }
            #[cfg(not(any(target_os = "macos", target_os = "ios", target_os = "android")))]
            let _ = (app, ereignis);
        });
}
