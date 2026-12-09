module.exports = {
  apps: [
    {
      name: "music-api",
      script: "dist/src/index.js",
      cwd: __dirname,
      exec_mode: "fork",
      instances: 1,
      env: {
        NODE_ENV: "production",
      },
    },
  ],
};
