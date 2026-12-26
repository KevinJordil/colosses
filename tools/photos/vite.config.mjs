// Un cache par poste : plusieurs copies du projet partagent le même node_modules.
export default { cacheDir: process.env.CACHE ?? '/tmp/vite', server: { hmr: false, fs: { strict: false } } };
