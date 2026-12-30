# ASAX CLI → Backend Feature Gap Map

Backend (Code.gs) exposes ~140 actions across 13 modules. The CLI (asax.js v2.7.0) already covers: markets, portfolio, trading journal, Kian economy, payroll basics, ASAX PAY (balance/topup/send/withdraw/mpesa/stake/unstake/loan/trade/approvals/mail/gmail), system (ping/version/update/help/menu/config/clear/exit).

Below are the backend actions NOT yet exposed as dedicated CLI commands, grouped by module, with suggested CLI commands.

## Priority 1 — High user-facing value (money, mail, devices, merchants)

### ASAX PAY — Merchants (till numbers, QR, business payments)

| Backend action | What it does | Suggested CLI command | Usage example | Login? | Danger? |
|---|---|---|---|---|---|
| `merchantApply` | Apply to become a merchant (biz name, category, phone, address) | `pay merch-apply` | `pay merch-apply "Kiosk" retail 0712345678 "Ngong Road"` | yes | yes |
| `merchantMine` | View your own merchant profile + till | `pay merch` | `pay merch` | yes | no |
| `merchantUpdate` | Update your business details | `pay merch-update` | `pay merch-update "New Name" "" "0712345678" "" "New desc"` | yes | yes |
| `merchantLookup` | Look up a business by till number | `pay merch-lookup` | `pay merch-lookup 1234567` | yes | no |
| `merchantPay` | Pay a merchant till (with fee) | `pay till` | `pay till 1234567 1500 "coffee"` | yes | yes |
| `merchantSales` | Your merchant sales totals (today/all) | `pay sales` | `pay sales` | yes | no |
| `merchantAdminList` | List all merchants + stats (CEO/Admin/Finance) | `pay merch-admin` | `pay merch-admin` | yes (admin) | no |
| `merchantDecide` | Approve/reject/suspend/reinstate a merchant | `pay merch-decide` | `pay merch-decide M123 approve "looks good"` | yes (admin) | yes |

### ASAX Mail (internal mail @finance.asax.co.ke)

| Backend action | What it does | Suggested CLI command | Usage example | Login? | Danger? |
|---|---|---|---|---|---|
| `mailInit` | Set up your ASAX Mail box | `mail init` | `mail init` | yes | no |
| `mailList` | List messages in a folder | `mail [folder]` | `mail inbox` / `mail sent` | yes | no |
| `mailGet` | Read one message | `mail read` | `mail read MSG123` | yes | no |
| `mailSend` | Send an internal message | `mail send` | `mail send krylov16 "Hello" "Meeting at 10"` | yes | yes |
| `mailMark` | Mark read/starred/trash | `mail mark` | `mail mark read MSG123` | yes | yes |
| `mailEmptyTrash` | Empty trash | `mail empty-trash` | `mail empty-trash` | yes | yes |
| `mailCounts` | Unread counts per folder | `mail counts` | `mail counts` | yes | no |

**Admin mail actions** (CEO/Admin): `mailAdminOverview`, `mailAdminBox`, `mailAdminBoxDel`, `mailAdminList`, `mailAdminListDel`, `mailAdminProvision`, `mailAdminLog` → `mail admin-*` family.

### ASAX Sentinel (device security)

| Backend action | What it does | Suggested CLI command | Usage example | Login? | Danger? |
|---|---|---|---|---|---|
| `secStatus` | Is this device trusted or locked | `device status` | `device status` | yes | no |
| `secSetKey` | Set / replace your 6-digit master key | `device key` | `device key 123456` | yes | yes |
| `secUnlock` | Approve this device with master key | `device unlock` | `device unlock` | yes | yes |
| `secBeat` | Device heartbeat | `device beat` | `device beat` | yes | no |
| `secRegister` | Register a device | `device register` | `device register` | yes | yes |
| `secDevices` | Your devices | `device list` | `device list` | yes | no |
| `secDeviceRemove` | Remove one of your devices | `device remove` | `device remove dev-abc` | yes | yes |

**Admin:** `secAdminList`, `secAdminLock`, `secAdminUnlock`, `secAdminResetKey`, `secAdminDevDel`, `secDeny`, `secTemp` → `device admin-*`.

### ASAX Engine (device fleet / remote commands)

| Backend action | What it does | Suggested CLI command | Usage example | Login? | Danger? |
|---|---|---|---|---|---|
| `engFleet` | Fleet overview | `fleet` | `fleet` | yes (admin) | no |
| `engPolicyList` | List policies | `policy list` | `policy list` | yes | no |
| `engPolicySet` | Create / change a policy | `policy set` | `policy set everyone max_trades 5` | yes | yes |
| `engPolicyDel` | Delete a policy | `policy del` | `policy del everyone max_trades` | yes | yes |
| `engCmdSend` | Send a command to devices | `cmd send` | `cmd send krylov16 reboot 60` | yes | yes |
| `engCmdList` | List commands | `cmd list` | `cmd list` | yes | no |
| `engLogList` | Read device logs | `log list` | `log list` | yes | no |
| `engKick` | Kick a device | `kick` | `kick krylov16` | yes | yes |

### Workspace (data sync, notifications, reminders, chat, themes)

| Backend action | What it does | Suggested CLI command | Usage example | Login? | Danger? |
|---|---|---|---|---|---|
| `pull` | Pull your data snapshot | `pull` | `pull` | yes | no |
| `poll` | Light check for new changes | `poll` | `poll` | yes | no |
| `kvGet` | Read a stored setting | `kv get` | `kv get asax_portfolio_v3` | yes | no |
| `kvSet` | Write a stored setting | `kv set` | `kv set mykey myvalue` | yes | yes |
| `notifAdd` | Create a notification | `notif add` | `notif add "Reminder" "Buy BTC"` | yes | yes |
| `notifMark` | Mark notifications read | `notif mark` | `notif mark N1 N2` | yes | yes |
| `notifClear` | Clear notifications | `notif clear` | `notif clear` | yes | yes |
| `remSave` | Save reminders | `remind` | `remind "Meeting" "2026-12-31 09:00"` | yes | yes |
| `chatSend` | Send a chat message | `chat` | `chat hello team` | yes | yes |
| `themeGet` | Read your ASAX Studio theme | `theme` | `theme` | yes | no |
| `themeSave` | Save your ASAX Studio theme | `theme set` | `theme set '{"bg":"dark"}'` | yes | yes |
| `userList` | Staff directory | `users` | `users` | yes | no |
| `userAdd` | Add a staff member | `user add` | `user add jdoe "John Doe" "CEO,Admin" 50000 1234` | yes (admin) | yes |
| `userUpdate` | Update a staff member | `user update` | `user update jdoe "John Doe" "Manager" "" ""` | yes (admin) | yes |

### Academy (progress, leaderboard, rooms)

| Backend action | What it does | Suggested CLI command | Usage example | Login? | Danger? |
|---|---|---|---|---|---|
| `acadSave` | Save your Academy progress | `acad save` | `acad save '{"done":{"1":1}}'` | yes | yes |
| `acadGet` | Read your Academy progress | `acad get` | `acad get` | yes | no |
| `acadBoard` | Academy leaderboard | `acad board` | `acad board` | yes | no |
| `roomPost` | Post to a room | `room post` | `room post chat "Good morning"` | yes | yes |
| `roomPoll` | Poll a room | `room poll` | `room poll` | yes | no |

### Versions (app version control)

| Backend action | What it does | Suggested CLI command | Usage example | Login? | Danger? |
|---|---|---|---|---|---|
| `appVersions` | All released versions | `versions` | `versions` | yes | no |
| `appRegister` | Register a new version | `versions register` | `versions register 2.8.0 "fixes" false hash` | yes (admin) | yes |
| `appForce` | Force devices onto a version | `versions force` | `versions force 2.8.0 true` | yes (admin) | yes |
| `appInstalled` | Report installed version | `versions installed` | `versions installed dev-id 2.8.0` | yes | no |
| `appStatus` | Version status | `versions status` | `versions status dev-id` | yes | no |
| `appVerify` | Verify a build | `versions verify` | `versions verify 2.8.0 dev-id hash` | yes | yes |
| `appSeal` | Seal a release | `versions seal` | `versions seal 2.8.0 replace hash` | yes (admin) | yes |

### Gmail sender (external email, CEO/Admin)

| Backend action | What it does | Suggested CLI command | Usage example | Login? | Danger? |
|---|---|---|---|---|---|
| `gmailStatus` | Is Gmail connected | `gmail status` | `gmail status` | yes | no |
| `gmailLog` | Sent-mail log | `gmail log` | `gmail log` | yes | no |
| `gmailReplies` | Incoming replies | `gmail replies` | `gmail replies` | yes | no |
| `gmailThread` | One conversation thread | `gmail thread` | `gmail thread THREAD_ID` | yes | no |

### Kian Economy (extra)

| Backend action | What it does | Suggested CLI command | Usage example | Login? | Danger? |
|---|---|---|---|---|---|
| `econLedger` | Ledger of Kian movements | `kian ledger` | `kian ledger` | yes | no |
| `econVerify` | Verify ledger integrity | `kian verify` | `kian verify` | yes | no |
| `econEventAdd` | Create an economy event | `kian event-add` | `kian event-add "Dividend" 500 30` | yes (admin) | yes |
| `econEventEnd` | End an economy event | `kian event-end` | `kian event-end EV123` | yes (admin) | yes |

### Auth (extra)

| Backend action | What it does | Suggested CLI command | Usage example | Login? | Danger? |
|---|---|---|---|---|---|
| `verifyPin` | Re-check your PIN | `pin verify` | `pin verify` | yes | yes |
| `changePin` | Change your PIN | `pin change` | `pin change old new` | yes | yes |
| `passkeyList` | List your passkeys | `passkey list` | `passkey list` | yes | no |
| `passkeyRemove` | Remove a passkey | `passkey remove` | `passkey remove cred-id` | yes | yes |
| `updateStatus` | Is a newer app version rolling out | `version status` | `version status` | yes | no |

---

## Recommended implementation order

**Phase 1 (immediate UI + highest value):**
1. Mail commands: `mail`, `mail read`, `mail send`, `mail counts`
2. Merchant commands: `pay merch`, `pay merch-apply`, `pay till`, `pay sales`
3. Device commands: `device list`, `device status`, `device unlock`

**Phase 2:**
4. Workspace: `kv`, `notif`, `remind`, `users`, `theme`
5. Engine: `fleet`, `policy`, `cmd`, `log`
6. Academy: `acad`, `room`
7. Sentinel admin: `device admin-*`
8. Versions: `versions`
9. Gmail: `gmail status/log/replies/thread`
10. Kian extras: `kian ledger`, `kian verify`
11. Auth extras: `pin`, `passkey`

## UI upgrade goals (keep the existing ASAX mint/silver theme)

- Keep the existing color palette: silver (#f4f6fb), mint (#9be6b4), cyan (#b0bce2), amber (#ffd98a), red (#ff8a8a), green (#9be6b4)
- Add: gradient headers, boxed panels, spinners, skeleton loaders, dropdown previews (already present — extend)
- Add: status badges, pill chips, progress bars, meters
- Add: `--json` flag on all commands for machine output
- Add: `--confirm`/`-y` consistency on all money actions
- Add: command descriptions in help with access badges (public/signed-in/admin/role)
- Make the interactive menu and shell feel "pro enterprise" — clearer grouping, better footers, update notifications prominent
