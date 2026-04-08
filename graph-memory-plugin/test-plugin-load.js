import plugin from './dist/index.js';

const mockInput = {
  directory: '/home/davinceyr/Mnemosyne',
  worktree: '/home/davinceyr/Mnemosyne',
  client: {}
};

plugin(mockInput)
  .then((result) => {
    console.log('Plugin loaded successfully');
    const toolEntries = Object.entries(result.tool || {});
    console.log('Tools registered:', toolEntries.length);
    toolEntries.forEach(([name, def]) => {
      console.log(`- ${name}: ${def.description.substring(0, 60)}...`);
    });
    process.exit(0);
  })
  .catch((err) => {
    console.error('Plugin failed to load:', err.message);
    process.exit(1);
  });

setTimeout(() => {
  console.error('Timeout: Plugin took too long to initialize');
  process.exit(1);
}, 10000);
