// The shelf, kept in this browser only. "books" holds the details, "files" the PDFs,
// so that listing the shelf does not load every file.
// Every function still answers when storage is blocked or full.

let opening;
function db() {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('mpamaky-pdf', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('books', { keyPath: 'id' });
      request.result.createObjectStore('files');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return opening;
}

async function run(mode, work, fallback) {
  try {
    const tx = (await db()).transaction(['books', 'files'], mode);
    const request = work(tx.objectStore('books'), tx.objectStore('files'));
    return await new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = tx.onerror = () => reject(tx.error);
    });
  } catch (error) {
    console.warn('Storage:', error);
    return fallback;
  }
}

export const list = async () =>
  (await run('readonly', books => books.getAll(), [])).sort((a, b) => b.opened - a.opened);
export const get = id => run('readonly', books => books.get(id));
export const file = id => run('readonly', (_, files) => files.get(id));
export const remove = id => run('readwrite', (books, files) => { files.delete(id); return books.delete(id); });

/** Saves a book with its file, or, without a file, updates a book already on the shelf. */
export async function save(book, blob) {
  if (!blob && !await get(book.id)) return false;
  return !!await run('readwrite', (books, files) => {
    if (blob) files.put(blob, book.id);
    return books.put(book);
  });
}
