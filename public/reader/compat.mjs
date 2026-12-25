// Older WebKit and Chromium versions need this in both the page and PDF worker.
if (typeof Promise.withResolvers !== 'function') {
  Object.defineProperty(Promise, 'withResolvers', {
    configurable: true, writable: true,
    value: function withResolvers() {
      let resolve, reject
      const promise = new this((ok, fail) => { resolve = ok; reject = fail })
      return { promise, resolve, reject }
    }
  })
}
if (typeof Promise.try !== 'function') {
  Object.defineProperty(Promise, 'try', {
    configurable: true, writable: true,
    value: function (fn, ...args) {
      return new this(resolve => resolve(fn(...args)))
    }
  })
}
