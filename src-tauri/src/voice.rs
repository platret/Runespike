use tauri::AppHandle;

fn is_clip(clip: &str) -> bool {
    !clip.is_empty() && clip.len() < 40 && clip.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-' || c == '/')
}

#[tauri::command]
pub async fn play_clip(app: AppHandle, clip: String, volume: f64) -> Result<bool, String> {
    if !is_clip(&clip) {
        return Ok(false);
    }
    let Some(sound) = app.asset_resolver().get(format!("voice/{clip}.mp3")).filter(|a| a.mime_type.starts_with("audio/")) else {
        return Ok(false);
    };
    tauri::async_runtime::spawn_blocking(move || play(&sound.bytes, volume.clamp(0.0, 1.0)))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(windows)]
fn source(mp3: &[u8]) -> windows::core::Result<windows::Media::Core::MediaSource> {
    use windows::Storage::Streams::{DataWriter, InMemoryRandomAccessStream};

    let stream = InMemoryRandomAccessStream::new()?;
    let writer = DataWriter::CreateDataWriter(&stream)?;
    writer.WriteBytes(mp3)?;
    writer.StoreAsync()?.get()?;
    writer.DetachStream()?;
    stream.Seek(0)?;
    windows::Media::Core::MediaSource::CreateFromStream(&stream, &"audio/mpeg".into())
}

#[cfg(windows)]
fn play(mp3: &[u8], volume: f64) -> Result<bool, String> {
    use std::sync::Mutex;
    use windows::Media::Playback::MediaPlayer;

    static PLAYER: Mutex<Option<MediaPlayer>> = Mutex::new(None);

    let run = || -> windows::core::Result<bool> {
        let source = source(mp3)?;
        let mut player = PLAYER.lock().unwrap_or_else(|e| e.into_inner());
        if player.is_none() {
            let fresh = MediaPlayer::new()?;
            fresh.CommandManager()?.SetIsEnabled(false)?;
            *player = Some(fresh);
        }
        if let Some(p) = player.as_ref() {
            p.SetVolume(volume)?;
            p.SetSource(&source)?;
            p.Play()?;
        }
        Ok(true)
    };
    run().map_err(|e| e.message())
}

#[cfg(not(windows))]
fn play(_: &[u8], _: f64) -> Result<bool, String> {
    Ok(false)
}

#[cfg(test)]
mod tests {
    #[test]
    fn only_takes_the_names_of_its_own_clips() {
        assert!(super::is_clip("en/dragon-60"));
        assert!(super::is_clip("pt/lane-back"));
        for bad in ["", "../secret", "en/dragon.mp3", "C:/x", "en\\buy"] {
            assert!(!super::is_clip(bad), "{bad}");
        }
    }

    #[cfg(windows)]
    #[test]
    #[ignore]
    fn windows_can_play_every_clip() {
        let mut heard = 0;
        for lang in ["en", "es", "pt"] {
            for file in std::fs::read_dir(format!("../public/voice/{lang}")).unwrap() {
                let path = file.unwrap().path();
                let source = super::source(&std::fs::read(&path).unwrap()).unwrap();
                source.OpenAsync().unwrap().get().unwrap();
                let seconds = source.Duration().unwrap().Value().unwrap().Duration as f64 / 1e7;
                assert!((1.0..5.0).contains(&seconds), "{path:?} is {seconds} s");
                heard += 1;
            }
        }
        assert_eq!(heard, 54);
        let mp3 = std::fs::read("../public/voice/en/dragon-60.mp3").unwrap();
        assert_eq!(super::play(&mp3, 0.0), Ok(true));
    }
}
