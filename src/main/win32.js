// The few Windows calls that Node and Electron do not offer. Read-only except for the registry
// helpers at the end, which only ever write under HKEY_CURRENT_USER.
import koffi from 'koffi';

const kernel32 = koffi.load('kernel32.dll');
const shell32 = koffi.load('shell32.dll');
const advapi32 = koffi.load('advapi32.dll');

const CreateFileW = kernel32.func('intptr_t __stdcall CreateFileW(const char16_t *name, uint32_t access, uint32_t share, void *security, uint32_t disposition, uint32_t flags, void *template)');
const CloseHandle = kernel32.func('bool __stdcall CloseHandle(intptr_t handle)');
const GetLastError = kernel32.func('uint32_t __stdcall GetLastError()');
const GetFileAttributesW = kernel32.func('uint32_t __stdcall GetFileAttributesW(const char16_t *name)');
const GetDriveTypeW = kernel32.func('uint32_t __stdcall GetDriveTypeW(const char16_t *root)');
const GetVolumePathNameW = kernel32.func('bool __stdcall GetVolumePathNameW(const char16_t *file, _Out_ uint8_t *root, uint32_t length)');
const GetVolumeNameForVolumeMountPointW = kernel32.func('bool __stdcall GetVolumeNameForVolumeMountPointW(const char16_t *root, _Out_ uint8_t *name, uint32_t length)');
const GetVolumeInformationW = kernel32.func('bool __stdcall GetVolumeInformationW(const char16_t *root, void *name, uint32_t nameLength, _Out_ uint32_t *serial, void *component, void *flags, _Out_ uint8_t *fileSystem, uint32_t fileSystemLength)');
const DeviceIoControl = kernel32.func('bool __stdcall DeviceIoControl(intptr_t handle, uint32_t code, const uint8_t *input, uint32_t inputSize, _Out_ uint8_t *output, uint32_t outputSize, _Out_ uint32_t *returned, void *overlapped)');
const OpenFileById = kernel32.func('intptr_t __stdcall OpenFileById(intptr_t volumeHint, const uint8_t *id, uint32_t access, uint32_t share, void *security, uint32_t flags)');
const GetFinalPathNameByHandleW = kernel32.func('uint32_t __stdcall GetFinalPathNameByHandleW(intptr_t handle, _Out_ uint8_t *name, uint32_t length, uint32_t flags)');
const SHQueryRecycleBinW = shell32.func('int32_t __stdcall SHQueryRecycleBinW(const char16_t *root, _Inout_ uint8_t *info)');
const SHQueryUserNotificationState = shell32.func('int32_t __stdcall SHQueryUserNotificationState(_Out_ int32_t *state)');
const RegGetValueW = advapi32.func('int32_t __stdcall RegGetValueW(intptr_t root, const char16_t *key, const char16_t *name, uint32_t flags, _Out_ uint32_t *type, _Out_ uint8_t *data, _Inout_ uint32_t *size)');
const RegSetKeyValueW = advapi32.func('int32_t __stdcall RegSetKeyValueW(intptr_t root, const char16_t *key, const char16_t *name, uint32_t type, const uint8_t *data, uint32_t size)');
const RegDeleteTreeW = advapi32.func('int32_t __stdcall RegDeleteTreeW(intptr_t root, const char16_t *key)');
const RegDeleteKeyValueW = advapi32.func('int32_t __stdcall RegDeleteKeyValueW(intptr_t root, const char16_t *key, const char16_t *name)');

const INVALID = -1;
const SHARE_ALL = 7;
const OPEN_EXISTING = 3;
const BACKUP_SEMANTICS = 0x02000000;
const DELETE = 0x00010000;
const PATH_CHARS = 32_768;

const ATTRIBUTE = {
  hidden: 0x2, system: 0x4, reparse: 0x400, offline: 0x1000, recallOnOpen: 0x40000, recallOnData: 0x400000,
};
const ERROR_SHARING_VIOLATION = 32;
const ERROR_LOCK_VIOLATION = 33;

const text = (buffer, chars) => {
  const value = buffer.toString('utf16le', 0, chars === undefined ? undefined : chars * 2);
  const end = value.indexOf('\0');
  return end === -1 ? value : value.slice(0, end);
};

export function attributes(file) {
  const value = GetFileAttributesW(file);
  if (value === 0xffffffff) return null;
  return {
    hidden: Boolean(value & ATTRIBUTE.hidden),
    system: Boolean(value & ATTRIBUTE.system),
    cloudOnly: Boolean(value & (ATTRIBUTE.offline | ATTRIBUTE.recallOnOpen | ATTRIBUTE.recallOnData)),
  };
}

function volumeRoot(file) {
  const buffer = Buffer.alloc(PATH_CHARS * 2);
  return GetVolumePathNameW(file, buffer, PATH_CHARS) ? text(buffer) : null;
}

function volumeName(root) {
  const buffer = Buffer.alloc(200);
  return GetVolumeNameForVolumeMountPointW(root, buffer, 100) ? text(buffer) : null;
}

/** USB hard drives call themselves "fixed", so the bus has to be asked as well. */
function busType(name) {
  const handle = CreateFileW(name.replace(/\\$/, ''), 0, SHARE_ALL, null, OPEN_EXISTING, 0, null);
  if (handle === INVALID) return null;
  try {
    const query = Buffer.alloc(12); // StorageDeviceProperty, PropertyStandardQuery
    const output = Buffer.alloc(1024);
    const returned = [0];
    if (!DeviceIoControl(handle, 0x002d1400, query, query.length, output, output.length, returned, null)) return null;
    return returned[0] >= 32 ? output.readUInt32LE(28) : null;
  } finally {
    CloseHandle(handle);
  }
}

const DRIVE = { removable: 2, fixed: 3, remote: 4, optical: 5 };
const EXTERNAL_BUS = new Set([4 /* 1394 */, 7 /* USB */]);
const NETWORK_BUS = new Set([9 /* iSCSI */]);

/** kind: 'local' | 'network' | 'removable' | 'unknown' */
export function volumeOf(file) {
  if (file.startsWith('\\\\')) return { kind: 'network', fileSystem: '' };
  const root = volumeRoot(file);
  if (!root) return { kind: 'unknown', fileSystem: '' };
  const type = GetDriveTypeW(root);
  if (type === DRIVE.remote) return { kind: 'network', fileSystem: '', root };
  if (type === DRIVE.removable || type === DRIVE.optical) return { kind: 'removable', fileSystem: '', root };
  const name = volumeName(root);
  const format = Buffer.alloc(64);
  if (type !== DRIVE.fixed || !name || !GetVolumeInformationW(root, null, 0, [0], null, null, format, 32)) {
    return { kind: 'unknown', fileSystem: '', root };
  }
  const bus = busType(name);
  let kind = 'local';
  if (bus === null) kind = 'unknown';
  else if (EXTERNAL_BUS.has(bus)) kind = 'removable';
  else if (NETWORK_BUS.has(bus)) kind = 'network';
  return { kind, fileSystem: text(format), root, name };
}

/** The current path of a file, given its NTFS ID and any path on the same volume. */
export function pathById(hint, ino) {
  const root = volumeRoot(hint);
  if (!root) return null;
  const volume = CreateFileW(root, 0, SHARE_ALL, null, OPEN_EXISTING, BACKUP_SEMANTICS, null);
  if (volume === INVALID) return null;
  let file = INVALID;
  try {
    const id = Buffer.alloc(24);
    id.writeUInt32LE(24, 0);
    id.writeBigUInt64LE(BigInt(ino), 8);
    file = OpenFileById(volume, id, 0, SHARE_ALL, null, BACKUP_SEMANTICS);
    if (file === INVALID) return null;
    const buffer = Buffer.alloc(PATH_CHARS * 2);
    const length = GetFinalPathNameByHandleW(file, buffer, PATH_CHARS, 0);
    if (!length || length >= PATH_CHARS) return null;
    const value = text(buffer, length);
    return value.startsWith('\\\\?\\UNC\\') ? `\\\\${value.slice(8)}` : value.replace(/^\\\\\?\\/, '');
  } finally {
    if (file !== INVALID) CloseHandle(file);
    CloseHandle(volume);
  }
}

/** True when any program has the file open. Asks for exclusive access and lets go at once. */
export function isInUse(file) {
  const handle = CreateFileW(file, DELETE, 0, null, OPEN_EXISTING, 0, null);
  if (handle !== INVALID) {
    CloseHandle(handle);
    return false;
  }
  const error = GetLastError();
  return error === ERROR_SHARING_VIOLATION || error === ERROR_LOCK_VIOLATION;
}

/** Bytes in the Recycle Bin of one disk, or null. A large bin takes seconds, hence the worker thread. */
export function binUsage(root) {
  const info = Buffer.alloc(24);
  info.writeUInt32LE(24, 0);
  return new Promise((resolve) => {
    SHQueryRecycleBinW.async(root, info, (error, result) => {
      resolve(!error && result === 0 ? Number(info.readBigInt64LE(8)) : null);
    });
  });
}

/** Whether Windows would show a notification to somebody right now. */
export function userIsAvailable() {
  const state = notificationState();
  return state === 5 || state === 7; // accepts notifications, or a normal Store app is in front
}

export function notificationState() {
  const state = [0];
  return SHQueryUserNotificationState(state) === 0 ? state[0] : null;
}

// ---- registry ---------------------------------------------------------------

export const HKCU = -2147483647;
export const HKLM = -2147483646;
const TYPE = { string: 1, expand: 2, dword: 4 };

/** A string, a number, or null when the value does not exist. */
export function readValue(root, key, name) {
  const type = [0];
  const size = [4096];
  const data = Buffer.alloc(size[0]);
  if (RegGetValueW(root, key, name, 0x0000ffff, type, data, size) !== 0) return null;
  if (type[0] === TYPE.dword) return data.readUInt32LE(0);
  if (type[0] === TYPE.string || type[0] === TYPE.expand) return text(data, size[0] / 2);
  return null;
}

export function writeString(key, name, value) {
  const data = Buffer.from(`${value}\0`, 'utf16le');
  const error = RegSetKeyValueW(HKCU, key, name, TYPE.string, data, data.length);
  if (error !== 0) throw new Error(`registry error ${error}`);
}

export function deleteValue(key, name) {
  return RegDeleteKeyValueW(HKCU, key, name) === 0;
}

/** Removes a key this app created. The last part of the path has to carry the app's own name. */
export function deleteOwnKey(key) {
  if (!/^Software\\Classes\\(.+\\)?BestBefore(\.[A-Za-z]+)*$/.test(key)) throw new Error('not a BestBefore key');
  return RegDeleteTreeW(HKCU, key) === 0;
}

export function bootId() {
  const key = 'SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Memory Management\\PrefetchParameters';
  return String(readValue(HKLM, key, 'BootId') ?? 'unknown');
}
