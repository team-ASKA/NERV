#!/usr/bin/env bash
# Prepares a new server: Ubuntu 22.04 or later, or Debian 12 or later. Run once:
#
#   sudo bash deploy/server-setup.sh
#
# Safe to run again. It installs Docker, opens only the ports that are needed,
# turns on security updates, adds swap, and tunes the network for live voice.
# It never changes how you sign in to the server, unless you add
# --keys-only, which turns off password sign-in once a key of yours is there.
set -euo pipefail

[[ $EUID -eq 0 ]] || { echo 'Run it with sudo.' >&2; exit 1; }
. /etc/os-release
case "${ID:-}" in ubuntu | debian) ;; *) echo "This is ${PRETTY_NAME:-not Ubuntu or Debian}. Install Docker by hand instead." >&2; exit 1 ;; esac
person=${SUDO_USER:-}
step() { printf '\n\033[1m%s\033[0m\n' "$*"; }
export DEBIAN_FRONTEND=noninteractive

step 'Updates'
apt-get update -q
apt-get upgrade -yq
apt-get install -yq ca-certificates curl git ufw unattended-upgrades fail2ban python3-systemd

step 'Security updates by themselves, with a restart at 03:30 when one needs it'
cat >/etc/apt/apt.conf.d/20auto-upgrades <<'TEXT'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT::Periodic::AutocleanInterval "7";
TEXT
cat >/etc/apt/apt.conf.d/52nerv <<'TEXT'
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "03:30";
Unattended-Upgrade::Remove-Unused-Dependencies "true";
TEXT
# So that 03:30 is the middle of the night here, not in London.
timedatectl set-timezone "${SERVER_TIMEZONE:-Asia/Kolkata}" || true

step 'Docker'
if ! command -v docker >/dev/null; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL "https://download.docker.com/linux/$ID/gpg" -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/$ID $VERSION_CODENAME stable" >/etc/apt/sources.list.d/docker.list
  apt-get update -q
  apt-get install -yq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
# Containers keep running while Docker itself is updated.
if [[ ! -e /etc/docker/daemon.json ]]; then
  mkdir -p /etc/docker
  echo '{ "live-restore": true, "log-driver": "json-file", "log-opts": { "max-size": "20m", "max-file": "5" } }' >/etc/docker/daemon.json
  systemctl restart docker
fi
systemctl enable --now docker >/dev/null
if [[ -n "$person" && "$person" != root ]]; then usermod -aG docker "$person"; fi

step 'Firewall: your own sign-in, web and nothing else'
# The port you are using at this moment is opened first, whatever it is.
# Ubuntu starts SSH only when somebody comes in. Until then it does not answer this, and 22 is right.
port=$(sshd -T 2>/dev/null | awk '$1 == "port" { print $2 }' | head -1 || true)
ufw allow "${port:-22}/tcp" >/dev/null
if [[ -n "${SSH_CONNECTION:-}" ]]; then ufw allow "$(awk '{ print $4 }' <<<"$SSH_CONNECTION")/tcp" >/dev/null; fi
ufw allow 80/tcp >/dev/null
ufw allow 443/tcp >/dev/null
ufw allow 443/udp >/dev/null
ufw default deny incoming >/dev/null
ufw default allow outgoing >/dev/null
ufw --force enable

step 'Addresses that keep guessing passwords are shut out for a while'
# From the system's journal: newer systems write no file about this.
printf '[sshd]\nenabled = true\nbackend = systemd\n' >/etc/fail2ban/jail.d/nerv.local
systemctl enable fail2ban >/dev/null 2>&1
systemctl restart fail2ban

step 'Swap, so that a busy minute does not stop the database'
if [[ -z "$(swapon --show --noheadings)" ]]; then
  if fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile; then
    grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >>/etc/fstab
  else
    rm -f /swapfile
    echo 'This server does not allow it. With 8 GB of memory that is no problem.'
  fi
fi

step 'Network, for live voice on mobile connections'
echo tcp_bbr >/etc/modules-load.d/nerv.conf
modprobe tcp_bbr 2>/dev/null || true
cat >/etc/sysctl.d/90-nerv.conf <<'TEXT'
# Copes far better with the lost packets of a phone on the move.
net.core.default_qdisc = fq
net.ipv4.tcp_congestion_control = bbr
# Speech comes after a silence, and must not start slowly.
net.ipv4.tcp_slow_start_after_idle = 0
# HTTP/3 needs more than the default.
net.core.rmem_max = 7500000
net.core.wmem_max = 7500000
vm.swappiness = 10
TEXT
sysctl --system >/dev/null 2>&1 || true

if [[ "${1:-}" == --keys-only ]]; then
  step 'Signing in to the server with a key only'
  home=$(getent passwd "${person:-root}" | cut -d: -f6)
  if [[ -s "$home/.ssh/authorized_keys" ]]; then
    printf 'PasswordAuthentication no\nKbdInteractiveAuthentication no\nPermitRootLogin prohibit-password\n' >/etc/ssh/sshd_config.d/10-nerv.conf
    if sshd -t; then systemctl reload ssh 2>/dev/null || systemctl reload sshd; else rm /etc/ssh/sshd_config.d/10-nerv.conf; echo 'That was not accepted, so nothing changed.' >&2; fi
    echo 'Before you close this window, sign in from another one to be sure.'
  else
    echo "There is no key for ${person:-root} yet, so password sign-in stays on. Add one with ssh-copy-id and run this again." >&2
  fi
fi

step 'Done'
for name in docker fail2ban; do
  systemctl is-active --quiet "$name" || echo "$name is not running. The reason: sudo journalctl -u $name" >&2
done
echo "Docker $(docker version --format '{{.Server.Version}}'), $(free -h | awk '/^Mem/ { print $2 }') of memory, $(nproc) processors."
if [[ -n "$person" && "$person" != root ]]; then echo "Sign out and in again so that $person may use Docker."; fi
echo 'Next: bash deploy/nerv.sh init'
