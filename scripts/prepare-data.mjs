import { constants } from 'node:fs';
import { access, open } from 'node:fs/promises';

const dataDirectory = '/var/lib/echoly';
const user = 1000;
const { O_DIRECTORY, O_NOFOLLOW, O_NONBLOCK, R_OK, W_OK, X_OK } = constants;

async function prepareData(repair) {
  const directory = await open(dataDirectory, O_DIRECTORY | O_NOFOLLOW);
  // Resolve the file relative to the open directory so checks and changes use the same directory.
  const statePath = `/proc/self/fd/${directory.fd}/state.json`;
  let state;
  try {
    try {
      state = await open(statePath, O_NOFOLLOW | O_NONBLOCK);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    const file = state && await state.stat();
    if (file && (!file.isFile() || file.nlink !== 1)) {
      throw new Error('state.json must be a regular file with one link.');
    }

    if (repair) {
      const folder = await directory.stat();
      if (folder.uid !== user || (folder.mode & 0o700) !== 0o700) {
        await directory.chown(user, user);
        await directory.chmod(0o750);
      }
      if (file && (file.uid !== user || (file.mode & 0o400) === 0)) {
        await state.chown(user, user);
        await state.chmod(0o600);
      }
    } else {
      await access(`/proc/self/fd/${directory.fd}`, W_OK | X_OK);
    }
  } finally {
    await state?.close();
    await directory.close();
  }
}

try {
  await prepareData(process.argv[2] === '--repair');
} catch (error) {
  console.error(`Echoly cannot prepare ${dataDirectory}: ${error.message}. Check the host mount permissions and UID mapping.`);
  process.exitCode = 1;
}
