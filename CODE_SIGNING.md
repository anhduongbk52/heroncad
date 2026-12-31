# Code signing policy

**English** | [Tiếng Việt](#chính-sách-ký-số)

**Status: not signed yet.** HeronCAD is preparing an application to [SignPath Foundation](https://signpath.org), which gives open source projects free code signing. It has not been submitted or approved, and no HeronCAD release so far is signed.

If the application is approved, this will apply to the releases signed from then on:

> Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org)

## Team roles

- Committers and reviewers: [anhduongbk52](https://github.com/anhduongbk52). Changes proposed by anyone else are reviewed by a committer before they are merged.
- Approvers: [anhduongbk52](https://github.com/anhduongbk52). Every signing request is approved by hand.

## How the installer is built

The [installer workflow](.github/workflows/installer.yml) builds the installer on GitHub from the source in this repository, runs the tests, checks the product name and version of the files and prints the SHA-256 of the installer. Only files built this way will be sent for signing. Versions 0.1.0 and 0.1.1 were built on a developer's computer.

## Privacy

This program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it.

HeronCAD has no account, telemetry, advertising, automatic crash reporting or automatic updates. Drawings stay on your computer unless you use one of these:

- **AI panel** (closed until you open it). It runs the assistant you choose in Options, [Claude Code](https://claude.com/claude-code) or [Codex](https://developers.openai.com/codex), which you install and sign in to yourself. Your messages, the files you attach, the drawing's file name, what is selected and the drawing data the AI reads, including pictures of the drawing, are sent to Anthropic (Claude Code), OpenAI (Codex) or the provider you set up in that program. If you choose a project folder, its path, the text of `HERONCAD.md`, the names of the documents in it and the contents of those the AI reads are sent too, until you remove the folder. If you leave the panel open, HeronCAD also asks that program whether you are signed in each time it starts. Both programs may send usage data of their own. See [Anthropic's privacy policy](https://www.anthropic.com/legal/privacy) and [Claude Code data usage](https://code.claude.com/docs/en/data-usage), or [OpenAI's privacy policy](https://openai.com/policies/privacy-policy/). To stop, close the panel; without the chosen program installed it does nothing.
- **Other AI assistants** that you connect through MCP. They receive the drawing data they read, under the privacy policy of the assistant you chose.
- **Files on a network share**. Opening or saving there uses your network. HeronCAD asks before it follows a reference in a drawing to a share you have not opened yourself.

**Error log.** When something fails, HeronCAD writes an entry to `%APPDATA%\heroncad\logs\errors.jsonl` on your computer: the time, the HeronCAD, Electron and Windows versions, the type of error, where in the program it happened, and the names of the last few built-in commands. It does not record drawing content, what you typed, file names, paths, layer or block names, your user name or the computer name: text that is not part of HeronCAD itself is removed before the entry is written. A name that is identical to a word in HeronCAD's own code, such as a layer called "name", can still appear in an error message. The log holds at most 100 entries and drops the oldest.

The log leaves your computer only if you send it. "Report a problem" (`REPORTBUG`) shows everything first and lets you edit it, then either copies it or opens a GitHub page in your browser with the text filled in. Opening that page passes the text to GitHub; it becomes public only when you submit it there. Drawings are never attached. To delete the log, use "Clear log" in the same window or delete the `logs` folder.

Like other programs based on Chromium, HeronCAD may look for proxy settings on your local network when Windows is set to detect them automatically. No drawing or personal data is involved.

Versions 0.1.0 and 0.1.1 can also download a spelling dictionary from Google on computers whose language Windows cannot spell-check, such as Vietnamese. No drawing data is sent. Later versions do not do this.

## Uninstall

Windows Settings → Apps → HeronCAD → Uninstall. Your settings, autosaved drawings and the error log are kept in `%APPDATA%\heroncad`; delete that folder to remove them too.

## Report a problem

Open an [issue](https://github.com/anhduongbk52/heroncad/issues) if a file that claims to be HeronCAD looks suspicious or does something not described here.

---

## Chính sách ký số

**Tình trạng: chưa ký.** HeronCAD đang chuẩn bị nộp đơn xin [SignPath Foundation](https://signpath.org), nơi ký số miễn phí cho dự án mã nguồn mở. Đơn chưa nộp, chưa được duyệt, và chưa bản HeronCAD nào được ký. Nếu được duyệt, câu tiếng Anh trong khung ở đầu trang sẽ áp dụng cho các bản được ký từ lúc đó.

**Vai trò.** Người viết, duyệt mã và người duyệt ký: [anhduongbk52](https://github.com/anhduongbk52). Thay đổi do người khác gửi đều được duyệt trước khi nhận. Mỗi lần ký đều phải duyệt tay.

**Cách tạo bộ cài.** GitHub tự dựng bộ cài từ mã nguồn trong kho này bằng [installer workflow](.github/workflows/installer.yml). Chỉ file dựng theo cách này mới được gửi đi ký. Bản 0.1.0 và 0.1.1 được đóng gói trên máy của người phát triển.

**Quyền riêng tư.** Chương trình không gửi thông tin nào tới hệ thống khác, trừ khi người dùng, người cài đặt hoặc người vận hành yêu cầu. HeronCAD không có tài khoản, không thu thập số liệu sử dụng, không quảng cáo, không tự báo lỗi về máy chủ, không tự cập nhật. Bản vẽ chỉ rời máy khi bạn dùng:

- **Khung AI** (đóng cho tới khi bạn mở). Khung này chạy trợ lý bạn chọn trong Tùy chọn, [Claude Code](https://claude.com/claude-code) hoặc [Codex](https://developers.openai.com/codex), do bạn tự cài và tự đăng nhập. Tin nhắn, file bạn đính kèm, tên file bản vẽ, phần đang chọn và dữ liệu bản vẽ mà AI đọc, kể cả ảnh chụp bản vẽ, được gửi tới Anthropic (Claude Code), OpenAI (Codex) hoặc nhà cung cấp bạn đã đặt trong chương trình đó. Nếu bạn chọn thư mục dự án thì đường dẫn của nó, nội dung `HERONCAD.md`, tên các tài liệu trong đó và nội dung tài liệu mà AI đọc cũng được gửi, cho tới khi bạn bỏ thư mục. Nếu để khung mở, mỗi lần khởi động HeronCAD cũng hỏi chương trình đó xem bạn đã đăng nhập chưa. Cả hai có thể gửi số liệu sử dụng của riêng chúng. Xem [chính sách quyền riêng tư của Anthropic](https://www.anthropic.com/legal/privacy) và [cách Claude Code dùng dữ liệu](https://code.claude.com/docs/en/data-usage), hoặc [chính sách quyền riêng tư của OpenAI](https://openai.com/policies/privacy-policy/). Muốn ngừng thì đóng khung; chưa cài chương trình đã chọn thì khung không làm gì.
- **Trợ lý AI khác** mà bạn nối qua MCP: trợ lý nhận dữ liệu bản vẽ mà nó đọc, theo chính sách của bên đó.
- **File trên ổ mạng**: mở, lưu ở đó thì dùng mạng của bạn. HeronCAD hỏi trước khi theo tham chiếu trong bản vẽ tới ổ mạng bạn chưa tự mở.

**Log lỗi.** Khi có lỗi, HeronCAD ghi một mục vào `%APPDATA%\heroncad\logs\errors.jsonl` trên máy bạn: thời gian, phiên bản HeronCAD, Electron và Windows, loại lỗi, vị trí lỗi trong chương trình và tên vài lệnh có sẵn vừa chạy. Log không ghi nội dung bản vẽ, chữ bạn gõ, tên file, đường dẫn, tên layer hay khối, tên người dùng hay tên máy: chữ nào không thuộc chính HeronCAD đều bị bỏ trước khi ghi. Tên trùng hẳn với một từ trong mã của HeronCAD, ví dụ layer tên "name", vẫn có thể hiện trong câu báo lỗi. Log giữ nhiều nhất 100 mục và tự bỏ mục cũ.

Log chỉ rời máy khi bạn tự gửi. "Báo lỗi" (`REPORTBUG`) hiện toàn bộ nội dung trước và cho sửa, rồi chép vào bộ nhớ tạm hoặc mở trang GitHub trong trình duyệt với nội dung điền sẵn. Mở trang đó là đã chuyển nội dung tới GitHub; nội dung chỉ thành công khai khi bạn bấm gửi ở đó. Bản vẽ không bao giờ được đính kèm. Muốn xóa log thì bấm "Xóa log" trong cửa sổ đó, hoặc xóa thư mục `logs`.

Như các chương trình dựa trên Chromium, HeronCAD có thể dò cấu hình proxy trong mạng nội bộ khi Windows đặt chế độ tự dò; không có dữ liệu bản vẽ hay cá nhân nào trong đó. Riêng bản 0.1.0 và 0.1.1 có thể tải từ điển chính tả từ Google trên máy dùng ngôn ngữ mà Windows không kiểm chính tả được, như tiếng Việt; không gửi dữ liệu bản vẽ. Các bản sau không còn việc này.

**Gỡ cài đặt.** Settings → Apps → HeronCAD → Uninstall. Thiết lập, bản tự lưu và log lỗi được giữ trong `%APPDATA%\heroncad`; xóa thư mục đó nếu muốn bỏ hết.
