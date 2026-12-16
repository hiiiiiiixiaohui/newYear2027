# 在零点之前

一个给她的跨年夜。点夜空放烟花，按住开出一颗心。元旦前一分钟会自己进入倒数。

改名字：编辑 `src/config.js` 里的 `me` 和 `her`，推送到 `main`。GitHub Actions 会自动构建，并发布到 GitHub Pages。

```bash
npm install
npm run server
npm run dev
```

写信和许愿同步需要旁边那个小服务。密钥只保存在运行服务的那台机器的 `server/data` 里。

要让 GitHub Pages 上的页面也能存信：把 `server` 部署到一台有公网 HTTPS 的机器，磁盘需要能保留 `server/data`。然后把 `public/config.json` 写成 `{ "api": "https://你的域名" }`，再推送到 `main`。页面是 https，所以存信地址也必须是 https。
