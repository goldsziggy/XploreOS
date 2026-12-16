#!/bin/bash
# Runs inside the KVM guest started by launch-builder-vm.sh.
# GitHub-hosted runners reject the mounts and setgroups calls osbuild makes
# while deploying a bootc container. A normal guest kernel allows them.
set -euxo pipefail
exec > /mnt/work/output/vm-build.log 2>&1

finish() {
  status=$?
  echo "${status}" > /mnt/work/output/vm-exit-code
  sync
  sleep 2
  poweroff || true
}
trap finish EXIT

mkdir -p /root/.config/containers /var/tmp/iso-output /var/tmp/image-builder-cache /var/tmp/osbuild-run
# The Ubuntu cloud image root is only a few GB until its partition is grown.
# The installer ISO is about 7 GB and is written on this disk.
rootdisk="$(lsblk -ndo PKNAME "$(findmnt -no SOURCE /)" | head -1)"
partnum="$(findmnt -no SOURCE / | grep -o '[0-9]*$' || true)"
if [ -n "${rootdisk}" ] && [ -n "${partnum}" ]; then
  growpart "/dev/${rootdisk}" "${partnum}" || true
fi
resize2fs "$(findmnt -no SOURCE /)" 2>/dev/null || xfs_growfs / || true
df -h
lsblk
cp /mnt/work/output/registry-auth.json /root/.config/containers/auth.json
chmod 600 /root/.config/containers/auth.json
# shellcheck disable=SC1091
source /mnt/work/output/build-refs.env

podman pull "${BIB_IMAGE}"
podman pull "${INSTALLER_REF}"
podman pull "${PAYLOAD_REF}"

podman run \
  --rm \
  --privileged \
  --pull=never \
  --security-opt label=disable \
  -v /mnt/work/os/iso/config.toml:/config.toml:ro \
  -v /var/tmp/iso-output:/output \
  -v /var/tmp/image-builder-cache:/var/cache/image-builder \
  -v /var/tmp/osbuild-run:/run/osbuild \
  -v /var/lib/containers/storage:/var/lib/containers/storage \
  "${BIB_IMAGE}" \
  build \
  --cache /var/cache/image-builder/store \
  --blueprint /config.toml \
  --output-dir /output \
  --bootc-ref "${INSTALLER_REF}" \
  --bootc-installer-payload-ref "${PAYLOAD_REF}" \
  --bootc-default-fs ext4 \
  bootc-installer

iso="$(find /var/tmp/iso-output -type f -name '*.iso' -print -quit)"
test -n "${iso}"
mkdir -p /mnt/work/output/bootiso
cp -a "${iso}" /mnt/work/output/bootiso/install.iso
sync
