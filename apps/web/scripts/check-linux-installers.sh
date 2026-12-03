#!/usr/bin/env bash
set -euo pipefail

# This installs and purges a package. Run only in a fresh, GitHub-hosted test VM.
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted && "${RUNNER_OS:-}" == Linux ]]
[[ -n "${DISPLAY:-}" && -c /dev/fuse ]]
bundle_dir="$(realpath "${1:?Informe o diretório dos pacotes Linux}")"
mapfile -d '' debs < <(find "$bundle_dir" -type f -name '*.deb' -print0)
mapfile -d '' appimages < <(find "$bundle_dir" -type f -name '*.AppImage' -print0)
[[ "${#debs[@]}" == 1 && "${#appimages[@]}" == 1 ]]
deb="${debs[0]}"
appimage="${appimages[0]}"
package="$(dpkg-deb -f "$deb" Package)"
version="$(dpkg-deb -f "$deb" Version)"
[[ "$package" == work-easy && ! -e /usr/bin/workeasy ]]
[[ "$(dpkg-query -W -f='${db:Status-Status}' "$package" 2>/dev/null || true)" != installed ]]
printf 'Linux %s, arquitetura %s, DEB %s %s\n' "$(uname -r)" "$(uname -m)" "$package" "$version"
sha256sum "$deb" "$appimage"

scratch="$(mktemp -d)"
active_pid=''
installed_by_test=false
stop_process() {
  if [[ -n "$active_pid" ]]; then
    kill -- "-$active_pid" 2>/dev/null || true
    wait "$active_pid" 2>/dev/null || true
    active_pid=''
  fi
}
cleanup() {
  stop_process
  if [[ "$installed_by_test" == true ]]; then sudo dpkg --purge "$package"; fi
  rm -rf "$scratch"
}
trap cleanup EXIT

mkdir -m 700 "$scratch/runtime" "$scratch/data" "$scratch/config" "$scratch/cache"
export XDG_RUNTIME_DIR="$scratch/runtime" XDG_DATA_HOME="$scratch/data"
export XDG_CONFIG_HOME="$scratch/config" XDG_CACHE_HOME="$scratch/cache"
export GDK_BACKEND=x11 LIBGL_ALWAYS_SOFTWARE=1 WEBKIT_DISABLE_DMABUF_RENDERER=1 LC_ALL=C
unset APPIMAGE_EXTRACT_AND_RUN

verify_window() {
  local launch_log="$scratch/launch.log"
  setsid "$1" > "$launch_log" 2>&1 &
  active_pid=$!
  local deadline=$((SECONDS + 30)) window geometry
  while (( SECONDS < deadline )) && kill -0 "$active_pid" 2>/dev/null; do
    while read -r window; do
      if geometry="$(xwininfo -id "$window" 2>/dev/null)" && [[ "$geometry" == *'Map State: IsViewable'* ]]; then
        printf 'Janela WorkEasy visível (%s).\n' "$window"
        stop_process
        return 0
      fi
    done < <(xwininfo -root -tree | awk '/"WorkEasy([:"])/ && /\("workeasy" / {print $1}')
    sleep 0.25
  done
  xwininfo -root -tree >&2 || true
  cat "$launch_log" >&2
  return 1
}

installed_by_test=true
sudo dpkg -i "$deb"
[[ "$(dpkg-query -W -f='${Version}' "$package")" == "$version" ]]
verify_window /usr/bin/workeasy
sudo dpkg --purge "$package"
installed_by_test=false
[[ ! -e /usr/bin/workeasy ]]
printf 'DEB instalado, aberto e removido.\n'

chmod u+x "$appimage"
setsid "$appimage" --appimage-mount > "$scratch/mount.out" 2> "$scratch/mount.err" &
active_pid=$!
if ! timeout 15 bash -c 'until [[ -s "$1" ]]; do kill -0 "$2" 2>/dev/null || exit 1; sleep 0.25; done' bash "$scratch/mount.out" "$active_pid"; then
  cat "$scratch/mount.err" >&2
  exit 1
fi
IFS= read -r mounted_at < "$scratch/mount.out"
[[ -x "$mounted_at/AppRun" ]]
filesystem="$(findmnt --noheadings --output FSTYPE --mountpoint "$mounted_at")"
[[ "$filesystem" == fuse* ]]
stop_process
verify_window "$appimage"
printf 'AppImage montado via %s e aberto diretamente.\n' "$filesystem"
