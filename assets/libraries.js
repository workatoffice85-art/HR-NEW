// Optional dependencies are shared by concurrent callers. Failed loads can be retried.
const loadPortalLibrary = (() => {
    const sources = {
        faceapi: 'https://cdn.jsdelivr.net/npm/face-api.js@0.22.2/dist/face-api.min.js',
        Chart: 'https://cdn.jsdelivr.net/npm/chart.js',
        XLSX: 'https://cdn.jsdelivr.net/npm/xlsx-js-style@1.2.0/dist/xlsx.min.js'
    };
    const pending = new Map();
    return function load(name) {
        if (window[name]) return Promise.resolve(window[name]);
        if (pending.has(name)) return pending.get(name);
        const promise = new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = sources[name];
            script.async = true;
            script.crossOrigin = 'anonymous';
            const timeout = setTimeout(fail, 60000);
            function fail() {
                clearTimeout(timeout);
                script.remove();
                reject(new Error('Failed to load ' + name));
            }
            script.onerror = fail;
            script.onload = () => {
                clearTimeout(timeout);
                if (window[name]) resolve(window[name]);
                else fail();
            };
            document.head.appendChild(script);
        });
        pending.set(name, promise);
        promise.catch(() => pending.delete(name));
        return promise;
    };
})();
