#!/usr/bin/env bash
set -euo pipefail

# This installs and purges a package. Run only in a fresh, GitHub-hosted test VM.
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted && "${RUNNER_OS:-}" == Linux ]]
[[ -n "${DISPLAY:-}" && -c /dev/fuse ]]
bundle_dir="$(realpath "${1:?Informe o diretório dos pacotes Linux}")"
baseline_dir="$(realpath "${2:?Informe o diretório dos pacotes da pré-release}")"
baseline_deb="$baseline_dir/WorkEasy_0.1.1_amd64.deb"
baseline_appimage="$baseline_dir/WorkEasy_0.1.1_amd64.AppImage"
[[ -f "$baseline_deb" && -f "$baseline_appimage" ]]
[[ -z "$(ip route show default)" && -z "$(ip -6 route show default)" ]]
mapfile -d '' debs < <(find "$bundle_dir" -type f -name '*.deb' -print0)
mapfile -d '' appimages < <(find "$bundle_dir" -type f -name '*.AppImage' -print0)
[[ "${#debs[@]}" == 1 && "${#appimages[@]}" == 1 ]]
deb="${debs[0]}"
appimage="${appimages[0]}"
package="$(dpkg-deb -f "$deb" Package)"
version="$(dpkg-deb -f "$deb" Version)"
baseline_version="$(dpkg-deb -f "$baseline_deb" Version)"
[[ "$package" == work-easy && ! -e /usr/bin/workeasy ]]
[[ "$(dpkg-query -W -f='${db:Status-Status}' "$package" 2>/dev/null || true)" != installed ]]
[[ "$(dpkg-deb -f "$baseline_deb" Package)" == "$package" ]]
[[ "$(dpkg-deb -f "$baseline_deb" Architecture)" == "$(dpkg-deb -f "$deb" Architecture)" ]]
[[ "$baseline_version" == 0.1.1 ]]
dpkg --compare-versions "$version" ge "$baseline_version"
printf 'Linux %s, arquitetura %s, DEB %s %s\n' "$(uname -r)" "$(uname -m)" "$package" "$version"
sha256sum "$baseline_deb" "$baseline_appimage" "$deb" "$appimage"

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

use_profile() {
  local profile="$scratch/$1"
  mkdir -m 700 "$profile" "$profile/runtime" "$profile/data" "$profile/config" "$profile/cache"
  export XDG_RUNTIME_DIR="$profile/runtime" XDG_DATA_HOME="$profile/data"
  export XDG_CONFIG_HOME="$profile/config" XDG_CACHE_HOME="$profile/cache"
}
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

verify_appimage() {
  local image="$1" mounted_at filesystem
  setsid "$image" --appimage-mount > "$scratch/mount.out" 2> "$scratch/mount.err" &
  active_pid=$!
  if ! timeout 15 bash -c 'until [[ -s "$1" ]]; do kill -0 "$2" 2>/dev/null || exit 1; sleep 0.25; done' bash "$scratch/mount.out" "$active_pid"; then
    cat "$scratch/mount.err" >&2
    return 1
  fi
  IFS= read -r mounted_at < "$scratch/mount.out"
  [[ -x "$mounted_at/AppRun" ]]
  filesystem="$(findmnt --noheadings --output FSTYPE --mountpoint "$mounted_at")"
  [[ "$filesystem" == fuse* ]]
  stop_process
  verify_window "$image"
  printf 'AppImage montado via %s e aberto diretamente.\n' "$filesystem"
}

record_profile_marker() {
  # Tauri creates this directory when the native WebView opens for the first time.
  local app_data="$XDG_DATA_HOME/br.com.workeasy"
  [[ -d "$app_data" ]]
  printf 'workeasy-upgrade-smoke:%s\n' "$1" > "$app_data/upgrade-smoke.txt"
}

verify_profile_marker() {
  [[ "$(cat "$XDG_DATA_HOME/br.com.workeasy/upgrade-smoke.txt")" == "workeasy-upgrade-smoke:$1" ]]
}

if [[ "$version" == "$baseline_version" ]]; then
  # Mark only the published baseline as an earlier package for dpkg. The payload stays intact.
  dpkg-deb --raw-extract "$baseline_deb" "$scratch/baseline-deb"
  sed -i '/^Version:/s/$/~upgrade-smoke/' "$scratch/baseline-deb/DEBIAN/control"
  baseline_deb="$scratch/baseline-smoke.deb"
  dpkg-deb --build --root-owner-group "$scratch/baseline-deb" "$baseline_deb"
  baseline_version="$(dpkg-deb -f "$baseline_deb" Version)"
fi
dpkg --compare-versions "$version" gt "$baseline_version"

use_profile clean-deb
installed_by_test=true
sudo dpkg -i "$deb"
[[ "$(dpkg-query -W -f='${Version}' "$package")" == "$version" ]]
verify_window /usr/bin/workeasy
sudo dpkg --purge "$package"
installed_by_test=false
[[ ! -e /usr/bin/workeasy ]]
printf 'DEB candidato instalado do zero, aberto e removido.\n'

use_profile deb
installed_by_test=true
sudo dpkg -i "$baseline_deb"
[[ "$(dpkg-query -W -f='${Version}' "$package")" == "$baseline_version" ]]
verify_window /usr/bin/workeasy
record_profile_marker deb
sudo dpkg -i "$deb"
[[ "$(dpkg-query -W -f='${Version}' "$package")" == "$version" ]]
verify_window /usr/bin/workeasy
verify_profile_marker deb
printf 'DEB atualizado de %s para %s e reaberto com o marcador do perfil.\n' "$baseline_version" "$version"
sudo dpkg --purge "$package"
installed_by_test=false
[[ ! -e /usr/bin/workeasy ]]
printf 'DEB removido.\n'

use_profile appimage
installed_image="$scratch/WorkEasy.AppImage"
install -m 755 "$baseline_appimage" "$installed_image"
verify_appimage "$installed_image"
record_profile_marker appimage
install -m 755 "$appimage" "$scratch/WorkEasy-next.AppImage"
mv -f "$scratch/WorkEasy-next.AppImage" "$installed_image"
verify_appimage "$installed_image"
verify_profile_marker appimage
printf 'AppImage substituído e reaberto com o marcador do perfil.\n'
