#!/bin/bash
# Boot a KVM guest on the GitHub runner and build the USB ISO there.
set -euxo pipefail

: "${INSTALLER_REF:?}"
: "${PAYLOAD_REF:?}"
: "${BIB_IMAGE:?}"

if ! test -c /dev/kvm; then
  echo "::error::No /dev/kvm on this runner. The USB installer build needs a KVM guest."
  ls -l /dev/kvm || true
  exit 1
fi

sudo apt-get update
sudo apt-get install -y qemu-system-x86 cloud-image-utils

mem_kb="$(awk '/MemAvailable/ {print $2}' /proc/meminfo)"
vm_mb="$((mem_kb / 1024 - 2048))"
if [ "${vm_mb}" -gt 10240 ]; then
  vm_mb=10240
fi
if [ "${vm_mb}" -lt 4096 ]; then
  echo "::error::Not enough free RAM (${vm_mb} MiB) for the installer VM."
  exit 1
fi

mkdir -p output
cat > output/build-refs.env << EOF
INSTALLER_REF=${INSTALLER_REF}
PAYLOAD_REF=${PAYLOAD_REF}
BIB_IMAGE=${BIB_IMAGE}
EOF
: > output/vm-build.log
rm -f output/vm-exit-code output/vm-serial.log

# The published images are what the guest pulls. Drop the runner's copies
# so the guest disk has room to grow.
sudo podman system prune -af || true
df -h

curl -fsSL -o output/builder-vm.img \
  https://cloud-images.ubuntu.com/noble/current/noble-server-cloudimg-amd64.img
# Podman keeps the installer, the payload, and image-builder, and osbuild
# copies them again before writing the ~7 GB ISO. 40 GB fills up.
qemu-img resize output/builder-vm.img 80G

cat > output/vm-meta-data << EOF
instance-id: xploreos-iso
local-hostname: xploreos-iso
EOF
cloud-localds output/vm-seed.iso os/iso/vm-user-data.yaml output/vm-meta-data

tail -f output/vm-build.log &
tail_pid=$!
cleanup() {
  kill "${tail_pid}" 2>/dev/null || true
}
trap cleanup EXIT

set +e
sudo timeout --signal=TERM 110m qemu-system-x86_64 \
  -enable-kvm \
  -cpu host \
  -m "${vm_mb}" \
  -smp 2 \
  -display none \
  -serial file:output/vm-serial.log \
  -drive file=output/builder-vm.img,if=virtio,format=qcow2 \
  -drive file=output/vm-seed.iso,if=virtio,format=raw \
  -netdev user,id=net0 \
  -device virtio-net-pci,netdev=net0 \
  -virtfs "local,path=${PWD},mount_tag=work,security_model=none,id=work"
qemu_rc=$?
set -e
cleanup
trap - EXIT

if [ ! -f output/vm-exit-code ]; then
  echo "::error::Installer VM did not finish (qemu exit ${qemu_rc})."
  tail -n 80 output/vm-serial.log || true
  tail -n 80 output/vm-build.log || true
  exit 1
fi
exit_code="$(cat output/vm-exit-code)"
if [ "${exit_code}" != "0" ]; then
  echo "::error::Installer build inside the VM failed (${exit_code})."
  tail -n 120 output/vm-build.log || true
  exit "${exit_code}"
fi
test -f output/bootiso/install.iso
