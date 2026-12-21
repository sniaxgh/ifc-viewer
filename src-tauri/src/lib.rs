use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{Emitter, Manager};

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

/// Liest eine übergebene IFC-Datei. Nur .ifc, damit die Oberfläche keine beliebigen Dateien lesen kann.
#[tauri::command]
fn lies_ifc(pfad: String) -> Result<tauri::ipc::Response, String> {
    let pfad = PathBuf::from(pfad);
    if !ist_ifc(&pfad) {
        return Err("Nur .ifc-Dateien können geöffnet werden".into());
    }
    std::fs::read(&pfad)
        .map(tauri::ipc::Response::new)
        .map_err(|e| format!("{}: {e}", pfad.display()))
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
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .manage(AusstehendeDateien::default())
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
            #[cfg(not(any(target_os = "macos", target_os = "ios")))]
            let _ = (app, ereignis);
        });
}
