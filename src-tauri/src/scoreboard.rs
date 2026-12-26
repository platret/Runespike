//! Finds League's scoreboard on screen while Tab is held, so the overlay can put each lane's gold
//! on it wherever the player keeps it and at any size. Only its golden frame is looked for, plus
//! the blue name that marks your own row.

use crate::{capture, gamewin, geom::PxRect, hotkey_poll, window, AppState};
use image::RgbaImage;
use serde::Serialize;
use std::sync::atomic::Ordering;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

const EVENT: &str = "scoreboard";
const TAB: i32 = 0x09;
const ALT: i32 = 0x12;
const LOOKS_MS: [u64; 5] = [60, 150, 270, 450, 700];
const LOOK_AGAIN: Duration = Duration::from_millis(900);

const WIDTH: f32 = 1514.0;
const HEIGHT: f32 = 607.0;
const SIDE: f32 = 560.0;
const ROW_FIRST: f32 = 114.0;
const ROW_STEP: f32 = 99.55;
const NAME_HALF: f32 = 9.0;
const NAMES: [(f32, f32); 2] = [(436.0, 750.0), (1143.0, 1480.0)];
const INNER: i32 = 6;
const GAP: i32 = 3;
const HINT_STEP: usize = 8;

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
pub struct Mine {
    pub right: bool,
    pub row: u8,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
pub struct Spot {
    pub x: f32,
    pub y: f32,
    pub w: f32,
    pub h: f32,
    pub mine: Option<Mine>,
}

struct Picture<'a> {
    raw: &'a [u8],
    w: i32,
    h: i32,
}

impl Picture<'_> {
    fn at(&self, x: i32, y: i32) -> Option<[i32; 3]> {
        if x < 0 || y < 0 || x >= self.w || y >= self.h {
            return None;
        }
        let i = (y as usize * self.w as usize + x as usize) * 4;
        Some([self.raw[i] as i32, self.raw[i + 1] as i32, self.raw[i + 2] as i32])
    }

    fn frame(&self, x: i32, y: i32, in_x: i32, in_y: i32) -> bool {
        let (Some(p), Some(inner)) = (self.at(x, y), self.at(x + in_x * INNER, y + in_y * INNER)) else { return false };
        p[0] >= 40 && p[0] > p[1] && p[1] >= p[2] && p[0] - p[2] >= 15 && inner.iter().all(|c| *c <= 85) && p[0] - inner[0] >= 20
    }

    fn longest_side(&self, x: i32, inward: i32) -> (i32, i32) {
        let (mut best, mut start, mut last) = ((0, 0), -1, -1);
        for y in 0..self.h {
            if !self.frame(x, y, inward, 0) {
                continue;
            }
            if start < 0 || y - last > GAP {
                start = y;
            }
            last = y;
            if last - start > best.1 - best.0 {
                best = (start, last);
            }
        }
        best
    }

    fn line(&self, rows: std::ops::Range<i32>, from: i32, to: i32, in_y: i32) -> Option<(i32, f32)> {
        let (a, b) = (from.min(to), from.max(to));
        let share = |y: i32| (a..b).step_by(4).filter(|x| self.frame(*x, y, 0, in_y)).count() as f32 / ((b - a) as f32 / 4.0).max(1.0);
        rows.map(|y| (y, share(y))).max_by(|l, r| l.1.total_cmp(&r.1)).filter(|l| l.1 >= 0.5)
    }

    fn blue(&self, x: std::ops::Range<i32>, y: std::ops::Range<i32>) -> usize {
        y.flat_map(|y| x.clone().map(move |x| (x, y))).filter(|(x, y)| self.at(*x, *y).is_some_and(|p| p[2] > 150 && p[2] - p[0] > 70)).count()
    }
}

fn own_row(pic: &Picture, left: f32, top: f32, k: f32) -> Option<Mine> {
    let mut seen: Vec<(usize, Mine)> = Vec::with_capacity(10);
    for (side, (from, to)) in NAMES.iter().enumerate() {
        for row in 0..5u8 {
            let y = top + (ROW_FIRST + ROW_STEP * row as f32) * k;
            let count = pic.blue((left + from * k) as i32..(left + to * k) as i32, (y - NAME_HALF * k) as i32..(y + NAME_HALF * k) as i32);
            seen.push((count, Mine { right: side == 1, row }));
        }
    }
    seen.sort_by_key(|s| std::cmp::Reverse(s.0));
    (seen[0].0 as f32 >= 25.0 * k * k && seen[0].0 >= 3 * seen[1].0.max(1)).then_some(seen[0].1)
}

pub fn find(img: &RgbaImage) -> Option<Spot> {
    let pic = Picture { raw: img.as_raw(), w: img.width() as i32, h: img.height() as i32 };
    let shortest = pic.h * 15 / 100;
    let mut best: Option<(f32, f32, f32, f32)> = None;
    for inward in [1, -1] {
        for x in 0..pic.w {
            let hints = (0..pic.h).step_by(HINT_STEP).filter(|y| pic.frame(x, *y, inward, 0)).count() as i32;
            if hints * HINT_STEP as i32 * 10 < shortest * 7 {
                continue;
            }
            let (start, end) = pic.longest_side(x, inward);
            let side = (end - start) as f32;
            if end - start < shortest {
                continue;
            }
            let (from, to) = (x + inward * (side * 0.1) as i32, x + inward * (side * 1.2) as i32);
            let Some((top, top_share)) = pic.line(start - (side * 0.1) as i32..start + 1, from, to, 1) else { continue };
            let expected = top + (side * HEIGHT / SIDE) as i32;
            let slack = (side * 0.08) as i32;
            let Some((bottom, bottom_share)) = pic.line(expected - slack..expected + slack, from, to, -1) else { continue };
            let k = (bottom - top) as f32 / HEIGHT;
            let left = if inward == 1 { x as f32 } else { x as f32 - WIDTH * k };
            if left < -4.0 || left + WIDTH * k > pic.w as f32 + 4.0 {
                continue;
            }
            let score = top_share + bottom_share;
            if best.is_none_or(|b| score > b.0) {
                best = Some((score, left, top as f32, k));
            }
        }
    }
    let (_, left, top, k) = best?;
    let (w, h) = (pic.w as f32, pic.h as f32);
    Some(Spot { x: left / w, y: top / h, w: WIDTH * k / w, h: HEIGHT * k / h, mine: own_row(&pic, left, top, k) })
}

fn wanted(app: &AppHandle) -> bool {
    let state = app.state::<AppState>();
    state.in_game.load(Ordering::Relaxed)
        && !state.hud_edit.load(Ordering::Relaxed)
        && state.flag("scoreboardGold", true)
        && state.game_mode.lock().is_ok_and(|m| *m == "CLASSIC")
        && window::game_in_front(app)
}

async fn look(area: Option<PxRect>) -> Option<Spot> {
    tauri::async_runtime::spawn_blocking(move || capture::picture(area).ok().and_then(|img| find(&img))).await.ok().flatten()
}

pub async fn watch(app: AppHandle) {
    let mut pressed: Option<Instant> = None;
    let mut looked: usize = 0;
    let mut found: Option<Instant> = None;
    loop {
        let ready = wanted(&app);
        tokio::time::sleep(Duration::from_millis(if ready { 30 } else { 400 })).await;
        if !(ready && hotkey_poll::vk_down(TAB) && !hotkey_poll::vk_down(ALT)) {
            if found.take().is_some() {
                let _ = app.emit_to("hud", EVENT, None::<Spot>);
            }
            pressed = None;
            looked = 0;
            continue;
        }
        let since = pressed.get_or_insert_with(Instant::now).elapsed();
        let due = match found {
            Some(at) => at.elapsed() >= LOOK_AGAIN,
            None => LOOKS_MS.get(looked).is_some_and(|ms| since >= Duration::from_millis(*ms)),
        };
        if !due {
            continue;
        }
        looked += 1;
        let spot = look(gamewin::current_area(&app)).await;
        if spot.is_some() || found.is_some() {
            let _ = app.emit_to("hud", EVENT, spot);
        }
        found = spot.map(|_| Instant::now());
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::Rgba;

    const GOLD: Rgba<u8> = Rgba([160, 135, 90, 255]);
    const PANEL: Rgba<u8> = Rgba([18, 28, 34, 255]);
    const NAME: Rgba<u8> = Rgba([72, 170, 225, 255]);

    fn screen(w: u32, h: u32) -> RgbaImage {
        RgbaImage::from_fn(w, h, |x, y| if (x / 7 + y / 5) % 3 == 0 { Rgba([92, 104, 70, 255]) } else { Rgba([60, 84, 52, 255]) })
    }

    fn fill(img: &mut RgbaImage, x: f32, y: f32, w: f32, h: f32, color: Rgba<u8>) {
        for yy in y.max(0.0) as u32..((y + h).max(0.0) as u32).min(img.height()) {
            for xx in x.max(0.0) as u32..((x + w).max(0.0) as u32).min(img.width()) {
                img.put_pixel(xx, yy, color);
            }
        }
    }

    fn draw(img: &mut RgbaImage, left: f32, top: f32, k: f32, mine: Mine) {
        let line = (3.0 * k).max(2.0);
        fill(img, left, top, WIDTH * k, HEIGHT * k, PANEL);
        fill(img, left + 25.0 * k, top, (WIDTH - 50.0) * k, line, GOLD);
        fill(img, left + 25.0 * k, top + HEIGHT * k, (WIDTH - 50.0) * k, line, GOLD);
        fill(img, left, top + 25.0 * k, line, SIDE * k, GOLD);
        fill(img, left + WIDTH * k, top + 25.0 * k, line, SIDE * k, GOLD);
        let name = left + NAMES[mine.right as usize].0 * k;
        fill(img, name, top + (ROW_FIRST + ROW_STEP * mine.row as f32 - 4.0) * k, 60.0 * k, 8.0 * k, NAME);
    }

    fn check(size: (u32, u32), left: f32, top: f32, k: f32, mine: Mine, cover: Option<(f32, f32)>) {
        let mut img = screen(size.0, size.1);
        draw(&mut img, left, top, k, mine);
        if let Some((x, w)) = cover {
            fill(&mut img, x, 0.0, w, size.1 as f32, Rgba([10, 12, 14, 255]));
        }
        let s = find(&img).expect("the scoreboard is found");
        let (w, h) = (size.0 as f32, size.1 as f32);
        assert!((s.x * w - left).abs() <= 6.0 && (s.y * h - top).abs() <= 4.0, "{s:?}");
        assert!((s.w * w - WIDTH * k).abs() <= 12.0 && (s.h * h - HEIGHT * k).abs() <= 5.0, "{s:?}");
        assert_eq!(s.mine, Some(mine));
    }

    #[test]
    fn finds_the_scoreboard_at_any_size_and_place() {
        check((1920, 1080), 203.0, 190.0, 1.0, Mine { right: false, row: 0 }, None);
        check((2560, 1440), 540.0, 300.0, 0.97, Mine { right: false, row: 3 }, None);
        check((2560, 1440), 90.0, 420.0, 1.35, Mine { right: true, row: 4 }, None);
        check((1280, 720), 160.0, 120.0, 0.62, Mine { right: true, row: 2 }, None);
    }

    #[test]
    fn one_covered_side_is_fine() {
        check((1920, 1080), 203.0, 190.0, 1.0, Mine { right: false, row: 1 }, Some((1500.0, 420.0)));
        check((1920, 1080), 203.0, 190.0, 1.0, Mine { right: true, row: 1 }, Some((0.0, 260.0)));
    }

    #[test]
    fn sees_nothing_without_a_scoreboard() {
        assert_eq!(find(&screen(1920, 1080)), None);
        let mut shop = screen(1920, 1080);
        fill(&mut shop, 400.0, 100.0, 1100.0, 800.0, PANEL);
        fill(&mut shop, 400.0, 100.0, 3.0, 800.0, GOLD);
        fill(&mut shop, 400.0, 100.0, 1100.0, 3.0, GOLD);
        assert_eq!(find(&shop), None);
    }

    #[test]
    #[ignore = "needs a real screenshot in SCOREBOARD_PNG"]
    fn finds_it_in_a_real_screenshot() {
        let path = std::env::var("SCOREBOARD_PNG").unwrap();
        let real = image::open(path).unwrap().to_rgba8();
        for scale in [0.6f32, 0.75, 1.0, 1.2, 1.4] {
            let (w, h) = ((real.width() as f32 * scale) as u32, (real.height() as f32 * scale) as u32);
            let img = image::imageops::resize(&real, w, h, image::imageops::FilterType::Triangle);
            let mut full = screen(w.max(2560), h.max(1440));
            image::imageops::overlay(&mut full, &img, 100, 40);
            let t = Instant::now();
            let s = find(&full);
            let to_ref = |s: Spot| ((s.x * full.width() as f32 - 100.0) / scale, (s.y * full.height() as f32 - 40.0) / scale, s.w * full.width() as f32 / scale, s.h * full.height() as f32 / scale, s.mine);
            println!("{scale}: {:?} in {:?}", s.map(to_ref), t.elapsed());
            assert!(s.is_some());
        }
    }
}
