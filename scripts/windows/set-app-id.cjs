// Stamp ComboDeck's Windows app id on shortcuts, so Start, the taskbar and recent files show them as
// ComboDeck (with the shortcut's icon) instead of as Electron. install-launcher.ps1 runs it with
// Electron, whose shell module can write the id; PowerShell cannot without COM interop:
//   electron.exe set-app-id.cjs <shortcut.lnk> [...]
// The id must match app.setAppUserModelId in packages/app/src/main/index.ts.
const { app, shell } = require('electron');

const APP_ID = 'ComboDeck.App';

app.whenReady().then(() => {
  let failed = false;
  for (const lnk of process.argv.slice(2).filter((a) => a.toLowerCase().endsWith('.lnk'))) {
    if (shell.writeShortcutLink(lnk, 'update', { appUserModelId: APP_ID })) console.log(`App id set: ${lnk}`);
    else {
      console.error(`Could not update ${lnk}`);
      failed = true;
    }
  }
  app.exit(failed ? 1 : 0);
});
