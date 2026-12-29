//! Small prepared-statement wrapper around Windows' inbox SQLite.
//! Each connection is thread-local. Statements borrow their bound text until finalized.
use crate::Result;
use std::{
    ffi::{CStr, CString, c_char, c_void},
    path::Path,
    ptr::null_mut,
};
type Handle = *mut c_void;
#[cfg_attr(windows, link(name = "winsqlite3"))]
#[cfg_attr(not(windows), link(name = "sqlite3"))]
unsafe extern "C" {
    fn sqlite3_open(file: *const c_char, db: *mut Handle) -> i32;
    fn sqlite3_close(db: Handle) -> i32;
    fn sqlite3_errmsg(db: Handle) -> *const c_char;
    fn sqlite3_busy_timeout(db: Handle, ms: i32) -> i32;
    fn sqlite3_prepare_v2(
        db: Handle,
        sql: *const c_char,
        n: i32,
        stmt: *mut Handle,
        tail: *mut *const c_char,
    ) -> i32;
    fn sqlite3_bind_text(
        stmt: Handle,
        pos: i32,
        text: *const c_char,
        n: i32,
        destructor: Option<unsafe extern "C" fn(Handle)>,
    ) -> i32;
    fn sqlite3_step(stmt: Handle) -> i32;
    fn sqlite3_column_count(stmt: Handle) -> i32;
    fn sqlite3_column_text(stmt: Handle, col: i32) -> *const c_char;
    fn sqlite3_finalize(stmt: Handle) -> i32;
}
pub struct Db(Handle);
struct Stmt(Handle);
impl Drop for Db {
    fn drop(&mut self) {
        unsafe {
            sqlite3_close(self.0);
        }
    }
}
impl Drop for Stmt {
    fn drop(&mut self) {
        unsafe {
            sqlite3_finalize(self.0);
        }
    }
}
fn c(s: &str) -> Result<CString> {
    CString::new(s).map_err(|_| "Unexpected null character".into())
}
impl Db {
    pub fn open(path: &Path) -> Result<Self> {
        let mut handle = null_mut();
        let result = unsafe { sqlite3_open(c(&path.to_string_lossy())?.as_ptr(), &mut handle) };
        if handle.is_null() {
            return Err("Cannot allocate SQLite connection".into());
        }
        let db = Db(handle);
        db.check(result)?;
        db.check(unsafe { sqlite3_busy_timeout(handle, 5000) })?;
        db.run("PRAGMA foreign_keys=ON", &[])?;
        Ok(db)
    }
    pub fn migrate(&self) -> Result<()> {
        match self.one("PRAGMA user_version", &[])?.as_deref() {
            Some("0") => {
                for statement in include_str!("001.sql")
                    .split(';')
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                {
                    self.run(statement, &[])?;
                }
            }
            Some("1") => {}
            _ => {
                return Err(
                    "Unsupported library schema. Update Plumi before opening this library.".into(),
                );
            }
        }
        Ok(())
    }
    fn check(&self, status: i32) -> Result<()> {
        if status == 0 {
            Ok(())
        } else {
            Err(unsafe { CStr::from_ptr(sqlite3_errmsg(self.0)) }
                .to_string_lossy()
                .into_owned())
        }
    }
    pub fn tx<T>(&self, f: impl FnOnce() -> Result<T>) -> Result<T> {
        self.run("BEGIN IMMEDIATE", &[])?;
        match f() {
            Ok(v) => {
                self.run("COMMIT", &[])?;
                Ok(v)
            }
            Err(e) => {
                let _ = self.run("ROLLBACK", &[]);
                Err(e)
            }
        }
    }
    pub fn run(&self, sql: &str, args: &[&str]) -> Result<()> {
        self.rows(sql, args).map(drop)
    }
    pub fn one(&self, sql: &str, args: &[&str]) -> Result<Option<String>> {
        Ok(self
            .rows(sql, args)?
            .into_iter()
            .next()
            .and_then(|r| r.into_iter().next()))
    }
    pub fn rows(&self, sql: &str, args: &[&str]) -> Result<Vec<Vec<String>>> {
        let fields = args.iter().map(|v| c(v)).collect::<Result<Vec<_>>>()?;
        let mut s = null_mut();
        let sql = c(sql)?;
        // SAFETY: SQL and text bindings are NUL-terminated. fields outlives stmt.
        unsafe {
            self.check(sqlite3_prepare_v2(
                self.0,
                sql.as_ptr(),
                -1,
                &mut s,
                null_mut(),
            ))?;
            if s.is_null() {
                return Err("Empty statement".into());
            }
            let stmt = Stmt(s);
            for (i, v) in fields.iter().enumerate() {
                self.check(sqlite3_bind_text(
                    stmt.0,
                    (i + 1) as i32,
                    v.as_ptr(),
                    -1,
                    None,
                ))?;
            }
            let mut out = vec![];
            loop {
                match sqlite3_step(stmt.0) {
                    100 => {
                        let mut row = vec![];
                        for i in 0..sqlite3_column_count(stmt.0) {
                            let p = sqlite3_column_text(stmt.0, i);
                            row.push(if p.is_null() {
                                String::new()
                            } else {
                                CStr::from_ptr(p).to_string_lossy().into_owned()
                            });
                        }
                        out.push(row)
                    }
                    101 => return Ok(out),
                    err => self.check(err)?,
                }
            }
        }
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn migrations_and_bindings() {
        let db = Db::open(Path::new(":memory:")).unwrap();
        db.migrate().unwrap();
        db.migrate().unwrap();
        let name = "林's ';DROP TABLE games;--";
        db.run("INSERT INTO collections VALUES('1',?,'star')", &[name])
            .unwrap();
        let fail: Result<()> = db.tx(|| {
            db.run("DELETE FROM collections", &[])?;
            Err("rollback".into())
        });
        assert!(fail.is_err());
        assert_eq!(
            db.one("SELECT name FROM collections", &[])
                .unwrap()
                .unwrap(),
            name
        );
        assert!(
            db.run("INSERT INTO memberships VALUES('1','bad')", &[])
                .is_err()
        );
    }
}
