# Cài đặt máy lập trình

[English](SETUP.md) | **Tiếng Việt**

Trang này dành cho người làm việc với mã nguồn HeronCAD trên Windows. Nếu chỉ dùng HeronCAD, hãy chạy bộ cài ở trang [Releases](https://github.com/anhduongbk52/heroncad/releases).

## Cần cài gì

| Công cụ | Dùng để | Mức cần |
|---|---|---|
| [Git](https://git-scm.com/download/win) | Lấy mã, commit | Bắt buộc |
| [Node.js 22](https://nodejs.org/dist/latest-v22.x/) (bản x64 `.msi`, có sẵn npm) | Chạy, test, build | Bắt buộc |
| [GitHub CLI](https://cli.github.com) | Đăng nhập GitHub, đẩy mã, phát hành | Khi đẩy mã hoặc phát hành |
| [ODA File Converter](https://www.opendesign.com/guestfiles/oda_file_converter) | Đọc và ghi DWG | Khi làm với DWG |
| [Python](https://www.python.org/downloads/windows/) và [ezdxf](https://pypi.org/project/ezdxf/) | Kiểm file DXF bằng công cụ độc lập | Nên có |
| AutoCAD | So cách hoạt động, thử mở file DXF | Tùy chọn |
| [VS Code](https://code.visualstudio.com) | Sửa mã | Tùy chọn |

Không cần cài riêng TypeScript, Vite, Vitest và Electron: `npm ci` tải đúng phiên bản dự án dùng.

## Lấy mã và chạy

Cài Git và Node.js, mở cửa sổ PowerShell **mới**, rồi chạy:

```powershell
git clone https://github.com/anhduongbk52/heroncad
cd heroncad
npm ci
npx install-electron
npm test
npm run app
```

`npm test` phải kết thúc mà không có test nào hỏng. Một vài test được bỏ qua vì cần file mẫu.

## Trước commit đầu tiên

Đăng nhập GitHub (chọn GitHub.com, HTTPS, rồi đăng nhập bằng trình duyệt):

```powershell
gh auth login
```

Đặt tên và email cho commit. Ai cũng xem được hai mục này, nên hãy dùng địa chỉ ẩn lấy ở GitHub → Settings → Emails:

```powershell
git config --global user.name "Tên của bạn"
git config --global user.email "ID+username@users.noreply.github.com"
```

## DWG

Cài ODA File Converter (bản Windows x64 `.msi`) vào thư mục mặc định trong `C:\Program Files\ODA`; HeronCAD tìm ở đó. Cài xong thì mở lại HeronCAD, không phải khai báo gì. Khi không có ODA, HeronCAD dùng AutoCAD để đổi DWG nếu máy có cài. DXF không cần cả hai.

## Kiểm file DXF

Khi cài Python, đánh dấu **Add python.exe to PATH**. Sau đó:

```powershell
python -m pip install ezdxf
```

Cho HeronCAD ghi một bản vẽ mẫu rồi kiểm:

```powershell
$env:HERONCAD_SAMPLE = "$env:TEMP\heroncad-sample.dxf"
npx vitest run tests/export.test.ts
python -m ezdxf audit $env:HERONCAD_SAMPLE
Remove-Item Env:HERONCAD_SAMPLE
```

## Lệnh hằng ngày

| Lệnh | Tác dụng |
|---|---|
| `npm run app` | Build rồi mở ứng dụng desktop |
| `npm run dev` | Chạy trong trình duyệt tại http://localhost:5178 (không có DWG) |
| `npm test` | Chạy toàn bộ test |
| `npx vitest run --maxWorkers=1` | Chạy toàn bộ test, nhẹ máy hơn |
| `npm run build` | Kiểm kiểu dữ liệu và build |
| `npm run dist` | Tạo bộ cài Windows trong thư mục `release` |

## Lỗi hay gặp

| Hiện tượng | Cách xử lý |
|---|---|
| `git`, `node`, `gh` hoặc `python` "is not recognized" | Đóng PowerShell rồi mở cửa sổ mới |
| `npm.ps1 cannot be loaded` | Gõ `npm.cmd` thay cho `npm`, `npx.cmd` thay cho `npx` |
| Cài `.msi` báo mã 1618 | Đang có phần mềm khác cài dở; chờ xong rồi cài lại |
| Không thấy `electron.exe` | Chạy `npx install-electron` trong thư mục mã |
| Cổng 5178 đang bận | Tắt `npm run dev` đang chạy ở chỗ khác |

Tiếp theo: [Đóng góp cho HeronCAD](CONTRIBUTING.vi.md).
