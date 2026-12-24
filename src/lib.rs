//! The xlang extension for Zed: it finds or downloads the language server and starts it.
//!
//! Everything else is data: the grammar (`tree-sitter-xlang/`) and the queries, tasks and settings
//! of the language (`languages/xlang/`). Language semantics belong to the compiler, which the
//! server (https://github.com/hasirciogluhq/xl-lsp) asks.

use std::fs;

use zed_extension_api::{self as zed, settings::LspSettings, LanguageServerId, Result};

const SERVER: &str = "xl-lsp";
const REPOSITORY: &str = "hasirciogluhq/xl-lsp";

struct XlangExtension {
    /// The downloaded server, once this session has checked for the newest release.
    downloaded: Option<String>,
}

impl zed::Extension for XlangExtension {
    fn new() -> Self {
        Self { downloaded: None }
    }

    /// The server is, in this order: `lsp.xl-lsp.binary.path` of the settings, `xl-lsp` on the
    /// `PATH` of the worktree, the newest release from GitHub.
    ///
    /// It runs with the shell environment of the worktree, because it starts `xl` from `PATH`.
    fn language_server_command(
        &mut self,
        id: &LanguageServerId,
        worktree: &zed::Worktree,
    ) -> Result<zed::Command> {
        let binary = LspSettings::for_worktree(SERVER, worktree)
            .ok()
            .and_then(|settings| settings.binary);
        let (path, args, extra_env) = match binary {
            Some(binary) => (binary.path, binary.arguments, binary.env),
            None => (None, None, None),
        };
        let command = match path.or_else(|| worktree.which(SERVER)) {
            Some(path) => path,
            None => self.download(id)?,
        };
        let mut env = worktree.shell_env();
        env.extend(extra_env.unwrap_or_default());
        Ok(zed::Command {
            command,
            args: args.unwrap_or_default(),
            env,
        })
    }

    fn language_server_initialization_options(
        &mut self,
        _id: &LanguageServerId,
        worktree: &zed::Worktree,
    ) -> Result<Option<zed::serde_json::Value>> {
        Ok(LspSettings::for_worktree(SERVER, worktree)
            .ok()
            .and_then(|settings| settings.initialization_options))
    }
}

impl XlangExtension {
    /// The path of the newest released server, downloaded into the directory of the extension
    /// unless it is there. When GitHub does not answer, a server downloaded before is used.
    fn download(&mut self, id: &LanguageServerId) -> Result<String> {
        if let Some(path) = &self.downloaded {
            if is_file(path) {
                return Ok(path.clone());
            }
        }
        let path = match install_newest(id) {
            Ok(path) => path,
            Err(error) => installed().ok_or_else(|| {
                format!("{error}; install {SERVER} from https://github.com/{REPOSITORY}/releases and put it on PATH")
            })?,
        };
        zed::set_language_server_installation_status(
            id,
            &zed::LanguageServerInstallationStatus::None,
        );
        self.downloaded = Some(path.clone());
        Ok(path)
    }
}

fn install_newest(id: &LanguageServerId) -> Result<String> {
    zed::set_language_server_installation_status(
        id,
        &zed::LanguageServerInstallationStatus::CheckingForUpdate,
    );
    let release = zed::latest_github_release(
        REPOSITORY,
        zed::GithubReleaseOptions {
            require_assets: true,
            pre_release: false,
        },
    )?;
    let (os, arch) = zed::current_platform();
    let name = asset_name(&release.version, os, arch)?;
    let asset = release
        .assets
        .iter()
        .find(|asset| asset.name == name)
        .ok_or_else(|| format!("{SERVER} {} has no {name}", release.version))?;

    let directory = format!("{SERVER}-{}", release.version);
    let path = format!("{directory}/{}", executable(os));
    if !is_file(&path) {
        zed::set_language_server_installation_status(
            id,
            &zed::LanguageServerInstallationStatus::Downloading,
        );
        let kind = match os {
            zed::Os::Windows => zed::DownloadedFileType::Zip,
            _ => zed::DownloadedFileType::GzipTar,
        };
        zed::download_file(&asset.download_url, &directory, kind)?;
        zed::make_file_executable(&path)?;
        remove_others(&directory);
    }
    Ok(path)
}

/// The archive of a release, as `scripts/dist.sh` of xl-lsp names it. An amd64 server also runs on
/// Windows on Arm, for which there is no archive.
fn asset_name(version: &str, os: zed::Os, arch: zed::Architecture) -> Result<String> {
    let version = version.trim_start_matches('v');
    let arch = match (os, arch) {
        (zed::Os::Windows, zed::Architecture::Aarch64) => "amd64",
        (_, zed::Architecture::Aarch64) => "arm64",
        (_, zed::Architecture::X8664) => "amd64",
        (_, zed::Architecture::X86) => return Err(format!("{SERVER} has no 32-bit build")),
    };
    Ok(match os {
        zed::Os::Mac => format!("{SERVER}_{version}_darwin_{arch}.tar.gz"),
        zed::Os::Linux => format!("{SERVER}_{version}_linux_{arch}.tar.gz"),
        zed::Os::Windows => format!("{SERVER}_{version}_windows_{arch}.zip"),
    })
}

fn executable(os: zed::Os) -> String {
    match os {
        zed::Os::Windows => format!("{SERVER}.exe"),
        _ => SERVER.to_string(),
    }
}

fn is_file(path: &str) -> bool {
    fs::metadata(path).is_ok_and(|metadata| metadata.is_file())
}

/// The directories of downloaded servers, relative to the directory of the extension.
fn downloads() -> Vec<String> {
    let Ok(entries) = fs::read_dir(".") else {
        return Vec::new();
    };
    entries
        .flatten()
        .filter_map(|entry| entry.file_name().into_string().ok())
        .filter(|name| name.starts_with("xl-lsp-"))
        .collect()
}

/// A server downloaded by an earlier session.
fn installed() -> Option<String> {
    let (os, _) = zed::current_platform();
    downloads()
        .into_iter()
        .map(|directory| format!("{directory}/{}", executable(os)))
        .find(|path| is_file(path))
}

fn remove_others(keep: &str) {
    for directory in downloads() {
        if directory != keep {
            fs::remove_dir_all(directory).ok();
        }
    }
}

zed::register_extension!(XlangExtension);

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn asset_names() {
        use zed::{Architecture::*, Os::*};
        let name = |os, arch| asset_name("v0.2.0", os, arch);
        assert_eq!(
            name(Mac, Aarch64).unwrap(),
            "xl-lsp_0.2.0_darwin_arm64.tar.gz"
        );
        assert_eq!(
            name(Linux, X8664).unwrap(),
            "xl-lsp_0.2.0_linux_amd64.tar.gz"
        );
        assert_eq!(
            name(Windows, X8664).unwrap(),
            "xl-lsp_0.2.0_windows_amd64.zip"
        );
        assert_eq!(
            name(Windows, Aarch64).unwrap(),
            "xl-lsp_0.2.0_windows_amd64.zip"
        );
        assert!(name(Linux, X86).is_err());
    }
}
