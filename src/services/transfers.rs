//! Artwork transfers share a bandwidth budget. Pausing stops scheduling new files
//! and reading the next chunk. The provider may close a long-idle response.
use crate::{Result, commands::Emitter, utils::err};
use serde_json::{Value, json};
use std::{
    sync::{
        Arc, Mutex,
        atomic::{AtomicU64, Ordering},
    },
    time::{Duration, Instant},
};
use tokio::sync::watch;
#[derive(Default, Clone, Copy)]
struct State {
    manual: bool,
    gaming: bool,
    auto: bool,
    cancelled: bool,
}
impl State {
    fn paused(self) -> bool {
        self.manual || self.gaming && self.auto
    }
}
pub struct Queue {
    emit: Emitter,
    state: watch::Sender<State>,
    rate: AtomicU64,
    parallel: AtomicU64,
    meter: Mutex<(Instant, usize, usize, u64, Instant)>,
    next: tokio::sync::Mutex<tokio::time::Instant>,
}
impl Queue {
    pub fn new(emit: Emitter, prefs: &Value) -> Arc<Self> {
        let q = Arc::new(Self {
            emit,
            state: watch::channel(State::default()).0,
            rate: 0.into(),
            parallel: 2.into(),
            meter: Mutex::new((Instant::now(), 0, 0, 0, Instant::now())),
            next: tokio::sync::Mutex::new(tokio::time::Instant::now()),
        });
        q.preferences(prefs);
        q
    }
    pub fn preferences(&self, p: &Value) {
        self.state
            .send_modify(|s| s.auto = p["pausePlaying"] == true);
        self.rate.store(
            p["bandwidth"].as_u64().unwrap_or(0).min(100) * 1024 * 1024,
            Ordering::Relaxed,
        );
        self.parallel.store(
            p["concurrent"].as_u64().unwrap_or(2).clamp(1, 4),
            Ordering::Relaxed,
        );
    }
    pub fn gaming(&self, on: bool) {
        self.state.send_modify(|s| s.gaming = on);
        self.progress(0, 0, true)
    }
    pub fn control(&self, action: &str) -> Result<()> {
        match action {
            "pause" | "resume" => self.state.send_modify(|s| s.manual = action == "pause"),
            "cancel" => self.state.send_modify(|s| s.cancelled = true),
            _ => return Err("Unsupported transfer action".into()),
        }
        self.progress(0, 0, true);
        Ok(())
    }
    pub fn begin(&self) {
        self.state.send_modify(|s| {
            s.manual = false;
            s.cancelled = false
        });
        self.total(0)
    }
    pub fn total(&self, total: usize) {
        *self.meter.lock().unwrap_or_else(|p| p.into_inner()) =
            (Instant::now(), 0, total, 0, Instant::now());
        self.progress(0, 0, true)
    }
    pub fn parallel(&self) -> usize {
        self.parallel.load(Ordering::Relaxed) as usize
    }
    pub async fn cancelled(&self) {
        let mut rx = self.state.subscribe();
        let _ = rx.wait_for(|s| s.cancelled).await;
    }
    pub async fn ready(&self) -> Result<()> {
        let mut rx = self.state.subscribe();
        let status = *rx
            .wait_for(|s| !s.paused() || s.cancelled)
            .await
            .map_err(err)?;
        if status.cancelled {
            Err("Cancelled".into())
        } else {
            Ok(())
        }
    }
    pub fn progress(&self, bytes: u64, done: usize, force: bool) {
        let Ok(mut m) = self.meter.lock() else { return };
        m.1 += done;
        m.3 += bytes;
        if !force && m.4.elapsed() < Duration::from_millis(220) {
            return;
        }
        m.4 = Instant::now();
        let elapsed = m.0.elapsed().as_secs_f64().max(0.01);
        let eta = if m.1 > 0 {
            (elapsed * m.2.saturating_sub(m.1) as f64 / m.1 as f64).ceil() as u64
        } else {
            0
        };
        let state = *self.state.borrow();
        (self.emit)(
            json!({"event":"transfer","done":m.1,"total":m.2,"bytes":m.3,"rate":(m.3 as f64/elapsed) as u64,"eta":eta,"paused":state.paused(),"auto":state.auto&&state.gaming}),
        );
    }
    pub async fn charge(&self, bytes: u64) -> Result<()> {
        let limit = self.rate.load(Ordering::Relaxed);
        if limit > 0 {
            let until = {
                let mut t = self.next.lock().await;
                *t = (*t).max(tokio::time::Instant::now())
                    + Duration::from_secs_f64(bytes as f64 / limit as f64);
                *t
            };
            tokio::time::sleep_until(until).await
        }
        self.progress(bytes, 0, false);
        self.ready().await
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[tokio::test]
    async fn pauses_cancels_resets() {
        let q = Queue::new(
            Arc::new(|_| {}),
            &json!({"pausePlaying":true,"concurrent":20}),
        );
        assert_eq!(q.parallel(), 4);
        q.begin();
        q.gaming(true);
        assert!(
            tokio::time::timeout(Duration::from_millis(20), q.ready())
                .await
                .is_err()
        );
        q.control("cancel").unwrap();
        assert!(q.ready().await.is_err());
        q.gaming(false);
        q.begin();
        assert!(q.ready().await.is_ok());
    }
}
