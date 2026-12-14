(() => {
  'use strict';

  function openVault() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) {
        reject(new Error('浏览器不支持本地曲谱库，请用普通浏览窗口打开。'));
        return;
      }
      const request = window.indexedDB.open('fretroom-library', 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('scores', { keyPath: 'id' });
        request.result.createObjectStore('media');
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('请关闭其他曲谱库页面后重试。'));
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => db.close();
        resolve(db);
      };
    });
  }

  // Only report success after the entire transaction has committed.
  async function run(stores, mode, work) {
    let db;
    try {
      db = await openVault();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(stores, mode);
        let result;
        tx.oncomplete = () => resolve(result);
        tx.onabort = () => reject(tx.error || new Error('本地曲谱库操作已中止。'));
        function attempt(fn) {
          try {
            result = fn();
          } catch (error) {
            reject(error);
            tx.abort();
          }
        }
        function read(request, next = value => value) {
          request.onsuccess = () => attempt(() => next(request.result));
        }
        attempt(() => work(tx, read));
      });
    } catch (error) {
      const messages = {
        QuotaExceededError: '浏览器本地存储空间不足，请释放空间后重试。',
        ConstraintError: '该曲谱已存在，请勿重复添加。',
        DataCloneError: '浏览器无法保存此文件，请更换浏览器或文件后重试。',
        SecurityError: '浏览器禁止了本地存储，请允许网站数据或用本地服务器打开曲谱库。'
      };
      if (error.name === 'Error') throw error;
      throw new Error(messages[error.name] || '本地曲谱库暂不可用，请检查浏览器的存储权限。');
    } finally {
      db?.close();
    }
  }

  function checkId(id) {
    if (typeof id !== 'string' || !id.trim()) throw new Error('曲谱编号不能为空。');
  }

  const timestamp = value => Number(value) || Date.parse(value) || 0;
  window.Vault = {
    async all() {
      const scores = await run('scores', 'readonly', (tx, read) =>
        read(tx.objectStore('scores').getAll()));
      return scores.sort((a, b) => timestamp(b.createdAt) - timestamp(a.createdAt));
    },

    async add(meta, files = {}) {
      checkId(meta?.id);
      const score = { ...meta, createdAt: meta.createdAt ?? Date.now() };
      const entries = Object.entries(files);
      if (entries.some(([, value]) => !(value instanceof Blob))) {
        throw new Error('请为曲谱选择有效的本地文件。');
      }
      return run(['scores', 'media'], 'readwrite', tx => {
        tx.objectStore('scores').add(score);
        const media = tx.objectStore('media');
        for (const [key, blob] of entries) media.add(blob, [score.id, key]);
        return score;
      });
    },

    async file(id, key) {
      checkId(id);
      const blob = await run('media', 'readonly', (tx, read) =>
        read(tx.objectStore('media').get([id, key])));
      if (!blob) throw new Error('未找到这份曲谱的本地文件。');
      return blob;
    },

    async update(meta) {
      checkId(meta?.id);
      return run('scores', 'readwrite', (tx, read) => {
        const scores = tx.objectStore('scores');
        read(scores.get(meta.id), previous => {
          if (!previous) throw new Error('未找到要更新的曲谱。');
          const score = { ...previous, ...meta, createdAt: previous.createdAt };
          scores.put(score);
          return score;
        });
      });
    },

    async remove(id) {
      checkId(id);
      return run(['scores', 'media'], 'readwrite', tx => {
        tx.objectStore('scores').delete(id);
        // All string keys sort before [] in IndexedDB composite keys.
        const range = IDBKeyRange.bound([id], [id, []], false, true);
        tx.objectStore('media').delete(range);
      });
    }
  };
})();
