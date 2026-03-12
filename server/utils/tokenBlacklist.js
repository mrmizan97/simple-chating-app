const blacklist = new Set();
const refreshBlacklist = new Set();

const addToBlacklist = (token) => blacklist.add(token);
const isBlacklisted = (token) => blacklist.has(token);
const addRefreshToBlacklist = (token) => refreshBlacklist.add(token);
const isRefreshBlacklisted = (token) => refreshBlacklist.has(token);

export { addToBlacklist, isBlacklisted, addRefreshToBlacklist, isRefreshBlacklisted };