# HeronCAD

[English](README.md) | **Tiếng Việt**

Phần mềm vẽ kỹ thuật 2D cho desktop, cách dùng theo LibreCAD/AutoCAD. Đọc và ghi DWG, DXF. Tên cũ là VICAD.

## Cài đặt

Cho Windows 10, 11 (64-bit): tải `HeronCAD-Setup-….exe` ở trang [Releases](https://github.com/anhduongbk52/heroncad/releases) rồi chạy. Không cần quyền quản trị hay Node.js. Gỡ trong Settings → Apps của Windows; thiết lập và bản tự lưu được giữ lại.

**Mở bản vẽ bằng nhấp đúp:** bộ cài thêm HeronCAD vào danh sách **Open with** của file DWG, DXF nhưng không đổi chương trình mặc định của bạn. Muốn đặt mặc định: bấm chuột phải vào một file `.dwg`, chọn **Open with → Choose another app → HeronCAD**, tích **Always use this app** rồi bấm OK; làm lại với file `.dxf`. Muốn quay về AutoCAD thì làm tương tự và chọn AutoCAD. HeronCAD đang chạy thì file mở thành thẻ mới.

Bộ cài chưa có chữ ký số nên Windows có thể hiện "Windows protected your PC". Chỉ tiếp tục (**More info → Run anyway**) khi file được tải từ đúng trang trên. Xem [Code signing policy](CODE_SIGNING.md#chính-sách-ký-số) (chính sách ký số và quyền riêng tư).

## Chạy từ mã nguồn

```
npm install
npm run app    # ứng dụng desktop
npm run dev    # chạy trong trình duyệt, http://localhost:5178
npm test       # kiểm thử
npm run dist   # tạo bộ cài Windows trong thư mục release
```

Các công cụ cần cài trước: xem [Cài đặt máy lập trình](SETUP.vi.md).

## Thao tác

- Gõ lệnh rồi Enter hoặc phím cách. Enter khi trống lặp lại lệnh trước, Esc hủy. Chuột phải tương đương Enter, đang chọn đối tượng thì mở menu nhanh.
- Dòng lệnh chỉ chiếm một hàng. Thông báo hiện đè lên đáy vùng vẽ rồi mờ đi sau vài giây; F2 mở cả lịch sử (kéo mép trên để đổi chiều cao, bấm × để đóng). Ctrl+9 ẩn dòng lệnh và đóng lịch sử, khi đó nó chỉ hiện lúc đang gõ hoặc đang chạy lệnh.
- Tọa độ: `x,y` tuyệt đối, `@dx,dy` tương đối, `@dài<góc` cực. Hoặc hướng con trỏ rồi nhập khoảng cách. Chỗ nào nhập số cũng gõ được phép tính: `50/2`, `24*2`, `@(100-20)/2,0`.
- `CAL` tính một biểu thức. Gõ `'CAL` khi lệnh khác đang hỏi số hoặc điểm thì kết quả trả lời luôn cho lệnh đó. Góc tính bằng độ.
  - Số: `+ - * / ^`, `sin cos tang asin acos atan sqrt sqr abs round trunc ln log exp`, `pi`, `cvunit(1,inch,mm)`.
  - Điểm: `[x,y]`, `[dài<góc]`, `[@dx,dy]`, `@` là điểm gần nhất. Dùng được với `dist ang rot ill plt pld vec nor`.
  - Lấy từ bản vẽ: `end mid cen int nod qua ins nea` hỏi bắt điểm, `cur` hỏi điểm bất kỳ, `rad` lấy bán kính đường tròn hoặc cung. `(mid+cen)/2` là điểm nằm giữa hai điểm đó; `dee` là khoảng cách giữa hai đầu mút.
  - Biến: `r1=25`, sau đó `r1*2`. Biến giữ tới khi đóng HeronCAD.
- Bắt điểm một lần khi đang hỏi điểm: `END MID CEN GCE NOD QUA INT EXT INS PER TAN NEA APP PAR NON`.
- In nhiều tỷ lệ trên một tờ: bấm tab Layout1 ở dưới khung vẽ, gõ MV để thêm khung nhìn, chọn tỷ lệ ở thanh trạng thái rồi khóa lại. Bấm đúp vào trong khung để sửa hình, bấm đúp ra ngoài để về giấy. Lệnh in ra đúng khổ giấy của layout, một tờ hoặc mọi tờ trong một PDF.
- Lăn chuột để phóng to, giữ nút giữa để kéo khung nhìn, nhấp đúp nút giữa để xem toàn bộ.
- Quét trái sang phải chọn đối tượng nằm trọn trong khung, phải sang trái chọn cả đối tượng chạm khung. Shift để bỏ chọn.
- Khi vẽ, gõ số vào ô cạnh con trỏ; Tab khóa ô đó và sang ô kế (dài/góc, rộng/cao, X/Y). F12 để tắt.
- Tab Xem đổi nền sáng/tối, bật thanh công cụ trái. Mũi tên sau các tên tab (Ctrl+F1) thu gọn Ribbon còn nút nhóm, rồi chỉ còn tên tab; khi đó bấm tên tab thì Ribbon hiện đè lên bản vẽ. Nhấp đúp vào tên tab để chuyển giữa thu gọn và đầy đủ.
- `LA`, `ST`, `D` mở bảng quản lý layer, kiểu chữ và kiểu kích thước, bố cục và tên gọi theo AutoCAD: đóng băng, khóa layer, sửa nhiều layer một lúc, kiểu con, giá trị đặt riêng, so sánh kiểu. Sửa một kiểu thì mọi đối tượng dùng nó đổi theo. Layer và kiểu được ghi thành bản ghi DXF/DWG chuẩn.
- Tab Trang chủ xếp nhóm như AutoCAD: Vẽ, Hiệu chỉnh, Chú thích, Layer, Khối, Thuộc tính, Tiện ích, Bảng tạm, Xem. Mũi tên trên nút liệt kê các cách khác, mũi tên ở tên nhóm mở các lệnh ít dùng (ghim để giữ mở); cửa sổ hẹp thì nhóm gập thành một nút.
- Chọn đối tượng rồi dùng nhóm Layer và Thuộc tính trên tab Trang chủ, hoặc bấm chuột phải, để đổi layer, màu, bề dày nét, kiểu nét. Không chọn gì thì các ô trên Ribbon đặt giá trị cho nét vẽ sắp tới.
- Dải thẻ ở mép phải hiện hoặc ẩn các bảng Layer, Thuộc tính, Khối và Trợ lý AI; đóng hết thì vùng vẽ rộng ra toàn bộ. Ctrl+1 bật tắt bảng Thuộc tính.
- `MA` chép layer, màu, kiểu nét, bề dày nét, kiểu chữ, kích thước, mẫu gạch: chọn đối tượng mẫu rồi bấm hoặc quét các đối tượng đích, đổi ngay; `S` để chọn phần được chép.
- `G` (GROUP) gộp nhóm, có hoặc không đặt tên: bấm một đối tượng là chọn cả nhóm, chép nhóm thì thành nhóm mới. `UNGROUP`, `GROUPEDIT`, Ctrl+H (bật tắt chọn cả nhóm) như AutoCAD; nhóm được giữ khi lưu DXF, DWG.
- `HIDE`, `ISOLATE` ẩn tạm đối tượng, `UNISOLATE` hiện lại; đối tượng ẩn vẫn được lưu đủ.
- Kích thước chạy theo hình: kéo giãn, dời, xoay, đổi tỉ lệ hay sửa đối tượng thì các kích thước bắt điểm vào nó tự cập nhật, kể cả trong khối và qua khung nhìn của layout. DRE gắn kích thước có sẵn vào hình (`A` tự tìm theo vị trí), DDA gỡ ra, DIMASSOC 1 để kích thước mới đứng riêng. Liên kết ghi trong DXF đúng kiểu kích thước liên kết của AutoCAD, dùng được cả hai chiều.
- Kéo nút nắm trên chữ kích thước, hoặc dùng DIMTEDIT, để dời chữ. Các lệnh kích thước và đo nhận cả nét nằm trong khối, khối lồng nhau và bản vẽ tham chiếu.
- Chỗ nào lệnh hỏi chiều dài hoặc góc (RECTANG, OFFSET, FILLET, chiều cao chữ...) thì gõ số hoặc bấm hai điểm để đo.
- Đa tuyến có điểm nắm ở đỉnh và ở giữa mỗi cạnh: kéo cạnh thẳng để dời cạnh, kéo cạnh cong để đổi độ cong. Hatch cũng vậy, thêm điểm tròn ở tâm để dời cả vùng.
- Chọn đối tượng: bấm vào nó hoặc kéo khung quét, có thể bắt đầu ngay trên một đối tượng. Quét trái sang phải lấy những gì nằm trọn bên trong, phải sang trái lấy mọi thứ khung chạm tới. Đang quét vẫn thu phóng và dời hình được. Giữ Shift để bỏ bớt, hoặc gõ `R` (bỏ), `A` (thêm).
- `S` (STRETCH) nhận nhiều khung quét cắt: đỉnh nằm trong khung nào cũng dời, đối tượng bấm riêng hoặc nằm trọn trong khung bao thì dời nguyên cái.
- Mỗi đối tượng có tỷ lệ kiểu nét riêng, nhân với LTSCALE: đặt trong bảng Thuộc tính hoặc bằng CHPROP. CELTSCALE đặt cho đối tượng vẽ mới.
- Con trỏ đổi theo bước của lệnh: hỏi điểm thì chỉ có dấu thập, chọn đối tượng thì chỉ có ô vuông, kèm ký hiệu của lệnh (cọ của `MA`, dấu xóa của `E`...).
- Khi bắt điểm hoặc dò góc, dấu thập vẫn theo chuột; điểm sẽ lấy hiện bằng ký hiệu bắt và hình xem trước. Chỉ bắt lưới (F9) làm dấu thập nhảy theo mắt lưới.
- Mỗi bản vẽ là một thẻ dưới Ribbon: Ctrl+N thêm bản mới, Ctrl+O mở một hoặc nhiều file, Ctrl+Tab chuyển thẻ, Ctrl+F4 đóng. Lệnh đang dở được giữ khi chuyển sang thẻ khác.
- `LANG` chọn giao diện tiếng Việt hoặc tiếng Anh (cũng ở trang đầu của `OP`). Mặc định là tiếng Anh, tên gọi theo AutoCAD.
- `OP` mở cấu hình: màu nền, cỡ dấu thập và ô chọn, tự lưu, chuột phải, dò góc, điểm nắm, chữ mặc định.
- Tùy chọn của mỗi lệnh hiện thành nút ở dòng lệnh: bấm nút hoặc gõ chữ cái trong ngoặc. Khi được hỏi chọn đối tượng, gõ ALL (tất cả), L (đối tượng cuối), P (nhóm trước), W hoặc C (khung bao, khung chạm) rồi hai góc, hoặc một điểm `x,y`.
- F3 bắt điểm, F7 lưới, F8 vuông góc, F9 bắt lưới, F10 dò góc, F11 dò điểm bắt.
- Dò điểm bắt (F11): để con trỏ dừng một chút trên điểm bắt, không bấm, điểm đó có dấu +; sau đó đi theo đường chấm kéo từ điểm đã đánh dấu, hoặc tới chỗ hai đường chấm cắt nhau. Gõ khoảng cách để đi đúng chừng đó theo đường chấm.
- Đối tượng nằm chồng nhau: chỉ vào rồi bấm Shift+Space để chuyển sang đối tượng kế tiếp, sau đó bấm chọn. Ctrl+W bật danh sách các đối tượng dưới con trỏ (SELECTIONCYCLING).
- Chữ được gõ và sửa ngay trên bản vẽ, đúng cỡ và góc. Enter xuống dòng, Enter ở dòng trống hoặc bấm ra ngoài là xong, Esc hủy. Sửa chữ một dòng thì Enter là xong.
- `LAS` (bộ thiết lập layer) lưu và khôi phục các bộ thiết lập layer có tên, ghi trong DXF theo cách của AutoCAD. DIMLAYER và HPLAYER đưa kích thước và gạch mặt cắt mới vào layer riêng. Layer khóa hiện mờ (LAYLOCKFADECTL).
- `DATAEXTRACTION` (DX, TRICHSOLIEU) thống kê khối, thuộc tính, layer, chiều dài, diện tích từ phần đang chọn, cả bản vẽ hoặc nhiều file. Chọn, xếp thứ tự, lọc, gộp và cộng các cột, rồi đặt thành bảng trong bản vẽ hoặc ghi ra XLSX, CSV. `DATALINKUPDATE` (DLU) cập nhật các bảng đã đặt.
- `BLOCKSPALETTE` (THUVIEN, ADCENTER) mở thư viện khối: thêm thư mục có file DWG, DXF, tìm theo tên, rồi bấm hoặc kéo hình thu nhỏ vào bản vẽ. Chèn được cả file, hoặc mở file ra để lấy từng khối bên trong.
- `PARTS` (BULONG, THEPHINH) chèn chi tiết tiêu chuẩn theo cỡ có sẵn hoặc kích thước tự nhập: bu lông, đai ốc, đệm, thép I, U, góc đều cạnh, hộp. Bấm đúp vào chi tiết đã đặt để đổi cỡ. Loại, quy cách, tiêu chuẩn và chiều dài được ghi thành thuộc tính nên DATAEXTRACTION đếm được.
- `SCRIPT` (SCR) chạy file lệnh AutoCAD (.scr). Dòng đang chạy hiện phía trên bản vẽ, Esc để dừng, `RESUME` chạy tiếp, `RSCRIPT` chạy lại, một lần Ctrl+Z hoàn tác cả lượt chạy.

| Nhóm | Lệnh |
|---|---|
| Vẽ | L, PL (cung theo tâm, bán kính, hướng, góc), C (T: tiếp xúc 2 đường), A (tâm, điểm cuối, góc, dây cung, hướng, bán kính), REC (D: nhập rộng rồi cao, A: diện tích, R: xoay, F: bo góc, C: vát góc), POL, EL, PO, T, H (gạch mặt cắt), SPL (đường cong), XL (đường dựng hình), RAY, DO, REVCLOUD, BO, DIV, ME, TB (bảng: dán được từ Excel, bấm đúp để sửa), MLINE (ML, hai đa tuyến song song, gộp nhóm), ADDSELECTED (vẽ thêm như mẫu), WIPEOUT (che phần nằm dưới; P: từ đa tuyến kín, F: khung) |
| Khối | B (tạo), I (chèn), ATT (ô thuộc tính), ED (sửa giá trị), X (phân rã), BE (sửa khối, mọi chỗ chèn đổi theo; BS lưu, BC đóng; bấm đúp vào khối cũng được), khối động (điểm nắm và bảng Thuộc tính đổi chiều dài, góc, lật, vị trí, trạng thái hiện, bảng tra và mảng của riêng một lần chèn; RESETBLOCK trả về ban đầu), REFEDIT (sửa khối ngay tại chỗ, đúng vị trí, góc xoay, tỷ lệ; phần còn lại của bản vẽ mờ đi nhưng vẫn bắt điểm được; REFSET thêm hoặc bớt đối tượng, REFCLOSE lưu hoặc bỏ), BURST (phá khối, thuộc tính thành chữ), ATTSYNC, RENAME (đổi tên), BATTMAN (đổi thứ tự, sửa, bỏ, đồng bộ thuộc tính khối) |
| Thư viện và chi tiết | BLOCKSPALETTE (THUVIEN, ADCENTER, ADC), BLOCKSPALETTECLOSE, PARTS (chi tiết tiêu chuẩn); `-INSERT` và `-BLOCK` dùng trên dòng lệnh |
| Tham chiếu | XREF (XR, bảng quản lý), XATTACH (XA, gắn DWG/DXF; có tham chiếu lồng nhau và overlay), IMAGEATTACH (IAT, gắn ảnh), IMAGECLIP (ICL, cắt ảnh), IMAGEADJUST (IAD), IMAGEFRAME, BASE; `-XREF` và `-IMAGE` dùng trên dòng lệnh, XCLIP (XC, cắt khối và xref, đảo được vùng cắt) |
| File | AUDIT (tìm và sửa lỗi), RECOVER (mở phần còn đọc được của file hỏng thành bản vẽ mới, không đụng file gốc), ETRANSMIT (một file ZIP gồm bản vẽ, tham chiếu, ảnh, font (cả font đã thêm); đường dẫn tương đối; kê file thiếu) |
| Sao chép | CO (`A`: nhiều bản cách đều), NCOPY (chép nét nằm trong khối), Ctrl+C, COPYBASE (Ctrl+Shift+C, có điểm gốc), Ctrl+V, PASTEBLOCK (Ctrl+Shift+V, dán thành khối), PASTEORIG (đúng tọa độ cũ). Dán được sang cửa sổ HeronCAD khác |
| Hiệu chỉnh | M, CO, RO, MI, SC, S, TR và EX (T: chọn biên, F: đường quét, C: khung quét, U: lùi), O (E: xóa gốc, L: layer, M: nhiều lần), F và CHA (T: không cắt cạnh, M: nhiều góc, Shift: góc nhọn), AR (R chữ nhật, PA theo đường, PO tròn), BR (điểm chọn là điểm ngắt thứ nhất), J, X, E, ED, LEN, AL, MA, PE, OVERKILL, HE (sửa gạch), DR (thứ tự trên dưới), G (gộp nhóm), REVERSE (đảo chiều), BLEND (nối cong trơn), BREAKATPOINT, EXTRIM (cắt mọi thứ ở một phía), MOCORO, CHPROP, SETBYLAYER, OOPS, HATCHTOBACK, TEXTTOFRONT; chữ: TJUST, TXT2MTXT, TORIENT, TEXTFIT, TCOUNT, TCIRCLE, ARRAYEDIT (cần đặt ARRAYASSOCIATIVITY = 1 lúc tạo mảng), SPLINEDIT (SPE), MLEDIT (chỗ giao, chữ T, góc của nét đôi), MLSTYLE, REGION (REG), SKETCH (vẽ tự do) |
| Ghép hình | UNI (hợp), SU (trừ), IN (phần chung), XOR (bỏ phần chung). Vòng nằm trong thành lỗ; lệnh báo diện tích kết quả |
| Vẽ kỹ thuật | DANHSO (đánh số chi tiết tăng dần, có đường dẫn), CATLIA (ký hiệu cắt lìa), CHUTHEODUONG (chữ theo đường, cung), TIEPTUYEN (hai đường tròn hoặc từ điểm), STAR, KHUNGBAO |
| Cắt và chia | AX (khớp hai đầu tới nét gần nhất), KHEHO (khe hở), CATKHUNG (chỉ giữ phần trong khung), CHIADOAN (chia thành đoạn rời), THEMDINH, XOADINH |
| Sắp xếp và chọn | CANHANG (căn mép, dàn đều), MR (di chuyển kèm xoay), SCALETEXT, SELCHAIN (chuỗi nét nối nhau), DAOCHON |
| Tính và thống kê | MASSPROP (diện tích, trọng tâm, mô men quán tính), TONGDAI (tổng chiều dài theo layer), DOKHE (khoảng cách ngắn nhất), THONGKE (đếm khối ra bảng) |
| Trích số liệu | DATAEXTRACTION (DX, EATTEXT, TRICHSOLIEU), DATALINKUPDATE (DLU) |
| File lệnh | SCRIPT (SCR), RSCRIPT, RESUME; `-LAYER`, `-INSERT`, `-BLOCK`, `-LINETYPE`, `-HATCH`, `-ARRAY`, `-MTEXT`, SOLID, CHANGE, CLAYER, CECOLOR, CELTYPE, TEXTSTYLE hỏi đúng thứ tự của AutoCAD |
| Kích thước | DLI, DAL, DAN, DRA, DDI, DCO, DBA, D (quản lý kiểu kích thước), MLD (đường dẫn), LE (đường dẫn nhiều đoạn), MLE (thêm, bỏ mũi tên), MLA (xếp thẳng hàng), QDIM (ghi nhanh cả hình), DOR (tọa độ, `O` đặt gốc), TOL (dung sai hình học), DIMARC (chiều dài cung), DIMSPACE (giãn đều), DIMTEDIT, DIMEDIT, DIMOVERRIDE, DIMUPDATE, DIMBREAK (ngắt chỗ giao), DIMJOGGED (DJO, bán kính gập), DIMJOGLINE (DJL), DIMINSPECT, DIMREASSOCIATE (DRE, gắn vào hình), DIMDISASSOCIATE (DDA, gỡ khỏi hình), DIMASSOC |
| Tâm | DCE (dấu tâm theo biến DIMCEN), CM (đường tâm lỗ), CL (đường tâm hai cạnh) |
| Layer | LA (quản lý layer), LAYISO, LAYUNISO, LAYOFF, LAYON, LAYFRZ, LAYTHW, LAYMCUR, LAYLCK, LAYULK, LAYMCH (chuyển đối tượng sang layer), LAYERP (trả layer về trước), COPYTOLAYER, LAYCUR (đưa về layer hiện hành), LAYMRG (gộp), LAYDEL (xóa cả đối tượng), LAYERSTATE (LAS, bộ thiết lập layer), LAYWALK (xem lần lượt từng layer), LAYTRANS (chuyển theo layer của file mẫu) |
| Layout | LAYOUT (LO) tạo, chép, đổi tên, xóa; MVIEW (MV) khung nhìn chữ nhật, đa giác, từ đối tượng, 2/3/4 khung, khóa, bật tắt; VPSCALE tỷ lệ; VPLAYER ẩn layer riêng từng khung; MS, PS, MODEL, CHSPACE, PSLTSCALE, PAGESETUP; ZOOM nhận `1/50XP`, VPCLIP, ALIGNSPACE, PSETUPIN (lấy thiết lập trang từ file khác) |
| Khung nhìn có tên | VIEW (V) lưu chỗ đang nhìn thành một tên, trong Model hoặc trên layout, kèm góc xoay, hệ trục và trạng thái layer nếu muốn, rồi mở lại, đổi tên, xóa; -VIEW làm việc đó ở dòng lệnh và lưu được một vùng chọn |
| Hệ trục | UCS đặt gốc và hướng trục X riêng: chỉ gốc rồi một điểm trên trục X, `3` ba điểm, `Z` quay, `OB` theo đối tượng, `V` theo màn hình, `P` trước đó, `W` hệ trục gốc, `NA` lưu và dùng lại theo tên. Tọa độ và góc gõ vào, ô tọa độ, lưới, vuông góc, dò góc, kích thước, chữ và bảng Thuộc tính đều theo nó; `*x,y` là tọa độ gốc. PLAN xoay màn hình Model theo hệ trục |
| Chia ô trong Model | VPORTS mở hộp thoại có hình xem trước để chia tab Model thành 2, 3 hoặc 4 ô, chia tiếp một ô, và lưu, mở, đổi tên, xóa cách chia đã đặt tên; -VPORTS làm việc đó ở dòng lệnh và ghép được hai ô. Kéo đường ranh giữa các ô để đổi cỡ, kéo chỗ hai đường gặp nhau để dời cả hai. Mỗi ô phóng to và di chuyển riêng; bấm vào ô hoặc nhấn Ctrl+R để làm việc ở ô đó, cả khi đang giữa một lệnh |
| Khung tên | KT: khung bản vẽ và khung tên A4 đến A0; chọn khung rồi gõ KT, hoặc bấm đúp vào khung, để sửa. Lệnh in tự lấy khổ giấy và tỷ lệ theo khung |
| Bắt điểm | OS: bảng cấu hình 14 kiểu bắt như AutoCAD, dùng được giữa lệnh; OSMODE; F3 bật tắt. Giữa lệnh gõ END, MID, CEN, GCE, NOD, QUA, INT, EXT, INS, PER, TAN, NEA, APP, PAR, NON hoặc Shift + chuột phải để chọn cho một điểm |
| Biến | DIMCEN, DIMTXT, DIMDEC, DIMASZ, DIMSCALE và các biến DIM khác, TEXTSIZE, FILLETRAD, OFFSETDIST, HPSCALE, HPANG, HPASSOC, HPISLANDDETECTION, CURSORSIZE, PICKBOX, GRIPS, GRIPSIZE, GRIPOBJLIMIT, POLARANG, ZOOMFACTOR, SAVETIME, PICKADD, DBLCLKEDIT, ISAVEBAK, DIMLAYER, HPLAYER, LAYLOCKFADECTL, SELECTIONCYCLING, WIPEOUTFRAME |
| In | PLOT (Ctrl+P): khổ A4-A0, tỷ lệ chuẩn, xuất PDF vector, kiểu nét in CTB; MULTIPLOT: mỗi khung, khối hoặc hình chữ nhật được chọn ra một trang, tự xoay cho hợp khổ giấy; PUBLISH: in layout của nhiều bản vẽ ra một hoặc nhiều PDF; PNGOUT, JPGOUT |
| Công cụ | OP, MEA (đo: `D` khoảng cách, `R` bán kính, `A` góc, `AR` diện tích), DI, AA, LI, ID, FIND, SELECTSIMILAR, FI hoặc QSELECT (lọc chọn, dùng được giữa lệnh), PU, ST, W, PR, LTS, Z, ZE, P, RE, CAL (máy tính, dùng được giữa lệnh), HIDE, ISOLATE, UNISOLATE, COLOR, LINETYPE, LWEIGHT, MULTIPLE, SETVAR, STATUS, UNITS (UN), LIMITS, COMPARE (so sánh hai bản vẽ), SPELL (SP, soát chính tả tiếng Việt), REPORTBUG (xem log lỗi trên máy và báo lỗi; không tự gửi gì) |

## Khung AI

Bấm Ctrl+Shift+A (hoặc gõ `AI`) để mở khung chat cạnh bản vẽ. Nói việc cần làm, ví dụ "vẽ mặt bích D200, 8 lỗ D18 trên vòng chia 160", hoặc chọn đối tượng rồi nói "kéo cái này dài thêm 20". AI vẽ ngay trong bản vẽ đang mở, nhờ bạn bấm điểm khi cần, và Ctrl+Z lùi được việc nó làm.

Khung này chạy [Claude Code](https://claude.com/claude-code) hoặc [Codex](https://developers.openai.com/codex) có sẵn trên máy bạn; chọn ở OP, trang AI. Dùng bên nào thì AI cũng chỉ có các công cụ HeronCAD bên dưới: không có dòng lệnh, không đụng file nào ngoài việc mở, lưu, xuất bản vẽ, đọc file bạn đính kèm và thư mục dự án bạn chọn. Với Codex, HeronCAD tắt công cụ chạy lệnh, sửa file, tìm web và các máy chủ MCP khác của bạn, chỉ riêng cho khung này, và không chạy bản Codex quá cũ chưa khóa được như vậy. Bạn tự đăng nhập bằng tài khoản hoặc khóa API của mình; HeronCAD không thấy và không giữ thông tin đăng nhập, lượng dùng tính vào tài khoản của bạn. Nội dung bạn gõ, file bạn đính kèm, dữ liệu bản vẽ và tài liệu dự án mà AI đọc được gửi tới Anthropic (Claude Code) hoặc OpenAI (Codex), hoặc nhà cung cấp bạn đã cấu hình ở đó. HeronCAD không trực thuộc và không được hai công ty này bảo trợ.

Nút **Đính kèm** đưa cho AI ảnh, PDF, Excel (`.xlsx`), TXT hoặc CSV, tối đa 10 file mỗi tin nhắn, mỗi file 30 MB. Kéo thả file vào khung hoặc Ctrl+V để dán ảnh chụp màn hình cũng được. Với PDF, AI nhận chữ và ảnh của bốn trang đầu, tự đọc tiếp các trang sau và phóng to được chỗ chữ nhỏ. Với Excel, AI đọc giá trị đã lưu, không đọc công thức. Bản vẽ DWG, DXF thì mở bằng OPEN, không đính kèm.

Nút **Thư mục dự án** giúp AI hiểu dự án trong mọi cuộc chat. Chọn một thư mục, lần sau HeronCAD vẫn nhớ. Ghi quy ước (layer, kiểu chữ, vật liệu) vào file `HERONCAD.md` trong đó: nút **Sửa quy ước** tạo sẵn file, và AI làm theo mỗi khi vẽ. Các tài liệu khác trong thư mục và thư mục con được liệt kê cho AI, cần file nào nó đọc file đó. Nếu thư mục có sẵn `HERONCAD.md`, hoặc người khác sửa file đó, HeronCAD cho bạn xem và hỏi trước khi AI làm theo; hãy xem kỹ file nhận từ người khác. AI không đọc được tài liệu ngoài thư mục và không sửa gì trong đó, chỉ thêm được một dòng vào `HERONCAD.md` sau khi bạn đã xem đúng nguyên văn và đồng ý.

Nút **Lịch sử** liệt kê các cuộc chat trước để mở lại và nói tiếp. Đó là bản ghi Claude Code hoặc Codex giữ trên máy bạn, mỗi bên một danh sách, HeronCAD không chép thêm bản nào. AI chỉ dùng được ổ mạng sau khi bạn đã tự mở một file hoặc chọn thư mục dự án ở đó. HeronCAD không giữ file đính kèm, nhưng phần đã gửi vẫn nằm trong các bản ghi đó.

## MCP: để trợ lý AI đọc và vẽ

HeronCAD có sẵn máy chủ [MCP](https://modelcontextprotocol.io). Mở HeronCAD bản desktop, rồi khai báo cầu nối với trợ lý. Cách nhanh nhất là vào OP, trang AI: ở đó có sẵn đoạn khai báo cho ChatGPT, Codex và Claude Code, đã điền đường dẫn của máy bạn, chỉ việc chép. Muốn tự làm với Claude Code, khi đã cài bằng bộ cài (không cần Node.js):

```powershell
claude mcp add --scope user heroncad --env ELECTRON_RUN_AS_NODE=1 -- "$env:LOCALAPPDATA\Programs\HeronCAD\HeronCAD.exe" "$env:LOCALAPPDATA\Programs\HeronCAD\resources\app.asar\electron\mcp.cjs"
```

Đã chọn thư mục cài khác thì thay đường dẫn cho đúng. Khi chạy từ mã nguồn (cần Node.js 20 trở lên):

```powershell
claude mcp add --scope user heroncad -- node "THƯ_MỤC_PHẦN_MỀM\electron\mcp.cjs"
```

Với Codex và ứng dụng ChatGPT trên máy tính, thêm vào `%USERPROFILE%\.codex\config.toml` (`heroncad_ask` có thể chờ bạn tới 5 phút nên cần thời hạn dài):

```toml
[mcp_servers.heroncad]
command = 'C:\Users\TÊN_BẠN\AppData\Local\Programs\HeronCAD\HeronCAD.exe'
args = ['C:\Users\TÊN_BẠN\AppData\Local\Programs\HeronCAD\resources\app.asar\electron\mcp.cjs']
env = { ELECTRON_RUN_AS_NODE = "1" }
tool_timeout_sec = 330
```

Với ứng dụng khác, khai báo máy chủ stdio với cùng `command`, `args` và biến môi trường như trên.

| Công cụ | Việc |
|---|---|
| `heroncad_drawings`, `heroncad_info`, `heroncad_query`, `heroncad_view` | Xem bản vẽ đang mở, layer, khối, đối tượng, ảnh chụp |
| `heroncad_context` | AI biết bạn đang chọn gì, xem vùng nào, vừa tự sửa gì: chọn một hình rồi nói "sửa cái này" |
| `heroncad_ask`, `heroncad_show` | AI nhờ bạn bấm điểm, chọn đối tượng ngay trên bản vẽ (Esc để bỏ qua), hoặc phóng tới và chọn sẵn chỗ cần bạn xem |
| `heroncad_draw`, `heroncad_update`, `heroncad_delete`, `heroncad_layer` | Vẽ, sửa, xóa, chỉnh layer bằng JSON |
| `heroncad_run`, `heroncad_commands` | Chạy mọi lệnh vẽ như gõ ở dòng lệnh |
| `heroncad_code` | AI tự viết JavaScript chạy ngay trong HeronCAD: tính toán, lặp, vẽ theo tham số, sửa hàng loạt. Chạy trong vùng cách ly (không mạng, không file), cả lượt là một bước hoàn tác, lỗi thì bản vẽ giữ nguyên |
| `heroncad_command_save`, `heroncad_command_list` | AI viết lệnh mới cho bạn, ví dụ `MATBICH`: hỏi tham số như lệnh có sẵn, có nút ở thẻ Lệnh của tôi. Chỉ cài khi bạn bấm đồng ý; xem mã, xóa bằng lệnh `MYCOMMANDS` |
| `heroncad_new`, `heroncad_open`, `heroncad_save`, `heroncad_pdf`, `heroncad_undo` | File, xuất PDF, hoàn tác |

- Mỗi lần gọi là một bước Ctrl+Z; có lỗi thì bản vẽ được trả về như cũ. Dòng lệnh ghi lại việc AI đã làm.
- AI không sửa khi bạn đang làm dở một lệnh trên cùng bản vẽ, và không ghi đè file đã có khi lưu sang tên mới.
- Kết nối chỉ trong máy, qua đường ống nội bộ. Tắt ở OP, trang AI.

## Mã nguồn

- `src/core`: hình học, gạch mặt cắt, khối, đối tượng, hiệu chỉnh, bộ máy lệnh, DXF. Không phụ thuộc giao diện.
- `src/core/mesh.ts`, `src/ui/gpu.ts`: nét của bản vẽ lớn (trên 1.500 đối tượng) do card đồ họa vẽ bằng WebGL2; máy không có thì tự vẽ bằng canvas.
- `src/ui`: canvas, bảng điều khiển, chuột và bàn phím.
- `electron`: vỏ desktop và máy chủ MCP (`mcp.cjs` là cầu stdio, `mcp-host.cjs` chạy trong ứng dụng, `mcp-tools.cjs` khai báo công cụ).

Thêm lệnh mới: viết một generator trong `src/core/commands3.ts` và thêm vào `MORE3`; dòng lệnh tự nhận. Muốn có nút trên Ribbon thì thêm tên lệnh vào `src/ui/ribbon.ts`. Nút lấy biểu tượng cùng tên trong `src/ui/icons.ts`.

## Giới hạn hiện tại

- Kiểu nét in: chỉ có bảng theo màu (CTB). Bản vẽ dùng kiểu nét in theo tên (STB) được báo khi mở và in theo màu đối tượng. Kiểu tô có hoa văn trong CTB in thành tô đặc, kiểu đường của CTB và độ xám của màu 9, 250-254 chỉ gần đúng. Máy có AutoCAD thì dùng file CTB của AutoCAD thay cho bảng dựng sẵn cùng tên. Chưa sửa được file CTB.
- MULTIPLOT nhận hình chữ nhật vẽ bằng một đa tuyến kín; khung ghép từ các đoạn thẳng chỉ nhận khi nằm trong khối. Khung khớp với nhiều khổ chuẩn thì dùng khổ dự phòng bạn chọn. Layout tính bằng inch chưa tự nhận khổ. PUBLISH và MULTIPLOT chỉ có ở bản cài trên máy.
- Ảnh xuất ra tối đa 16384 điểm mỗi cạnh và 150 triệu điểm ảnh.
- DATAEXTRACTION mặc định đếm các khối đặt trực tiếp trong Model trên layer đang hiện, giống THONGKE. Khối lồng nhau, phần bên trong xref, layer tắt hoặc đóng băng chỉ tính khi bạn đánh dấu; bản thân xref không bao giờ tính là một khối. Khối bị lật được đếm chung; thêm cột Lật gương để tách riêng. Giá trị thuộc tính không bị làm tròn, mã như 007 vẫn là chữ. Khối động được đếm theo tên khối gốc, dù đang ở hình nào. Bảng lập từ phần đang chọn thì DATALINKUPDATE không tự cập nhật được: hãy chọn lại các đối tượng cùng bảng rồi chạy DATAEXTRACTION. XLSX chỉ có ở bản desktop.
- Khối động: tạo bằng AutoCAD, dùng được trong HeronCAD; chưa tạo hay sửa tham số được ở đây. Khối có ràng buộc kích thước, bảng thuộc tính khối hoặc tham số người dùng thì giữ nguyên dữ liệu và hình nhưng chưa chỉnh được, và có báo. Điểm nắm canh hướng chưa có tác dụng.
- Thư viện khối: chỉ có ở bản desktop, mỗi thư mục tối đa 20.000 file, sâu 8 cấp. Ảnh và xref nằm trong file thư viện không được đưa theo và có báo. Hình thu nhỏ tự dựng cho DWG tới 3 MB, DXF tới 8 MB.
- Chi tiết tiêu chuẩn: chỉ có các cỡ đã đối chiếu với bảng công bố của nhà sản xuất. Bu lông ISO 4014 và ISO 4017, đai ốc ISO 4032, đệm ISO 7089 từ M5 đến M30 (M5, M6, M8, M10, M12, M16, M20, M24, M30); IPE và UPN từ 80 đến 300 (EN 10365); thép góc đều cạnh từ 40 đến 150 (EN 10056-1). Số liệu bu lông, đai ốc và thép hình lấy từ [Westfield Fasteners](https://www.westfieldfasteners.co.uk), [wermac.org](https://wermac.org) và [ArcelorMittal Orange Book](https://orangebook.arcelormittal.com); đệm từ [fasten.it](https://fasten.it) và McMaster-Carr. Chiều cao đai ốc mới có một nguồn. Thép hộp không có bảng cỡ, bạn tự nhập kích thước; bán kính góc gợi ý là giữa khoảng cho phép của EN 10219-2. Hình vẽ đã đơn giản hóa (không có cung vát ở đầu lục giác), không thay cho tiêu chuẩn khi đặt hàng hay tính toán.
- OFFSET: đa tuyến hở uốn gần chính nó có thể còn vài đoạn gần hình gốc hơn khoảng cách đã đặt; AutoCAD cắt bỏ các đoạn đó. Hatch chuyển màu: kiểu CURVED, các kiểu cầu và một số giá trị lệch chỉ tô gần đúng, có báo khi mở.
- SCRIPT: không chạy AutoLISP. Gặp lệnh lạ hoặc giá trị sai thì dừng và báo số dòng. Lệnh mở, đóng bản vẽ không chạy trong file lệnh; lệnh đọc, ghi file luôn hỏi trước. File lệnh không có cách nào chạy chương trình khác. DELAY chỉ dùng giữa hai lệnh; lệnh còn đang hỏi khi hết file thì được kết thúc. Các lệnh hỏi như AutoCAD khi đọc file lệnh: FILLET R và CHAMFER D đặt xong là hết lệnh, COPY chép một lần trừ khi có M, TRIM và EXTEND hỏi biên trước, MTEXT đọc từng dòng tới khi gặp dòng trống. Gạch mặt cắt và mảng thì dùng -HATCH và -ARRAY; HATCH và ARRAY hỏi theo thứ tự khác. -HATCH chỉ có chọn mẫu và chọn đối tượng, CHANGE chỉ đổi thuộc tính, SOLID được lưu thành hatch tô đặc, nên -ARRAY tròn không xoay đặt nó theo tâm chứ không theo điểm đầu. File lệnh không ghi chiều cao chữ thì HeronCAD dùng mặc định của mình (3,5; AutoCAD hệ mét: 2,5). Hãy thử trên bản sao trước.
- MTEXT giữ phông, cỡ, độ rộng, độ nghiêng, màu và gạch chân của từng đoạn chữ; mã gốc được lưu lại nguyên vẹn nếu bạn không sửa chữ. Sửa nội dung, đổi phông hoặc kiểu chữ thì cả khối về một định dạng. Chữ tự ngắt dòng theo bề rộng khung; chưa theo tab và thụt lề ghi trong đoạn, phân số xếp chồng hiện dạng 1/2; mỗi ô bảng chỉ có một định dạng. Chữ gõ của kích thước và chữ có trường cũng giữ định dạng.
- Khi mở DXF: khối, gạch mặt cắt, spline, đường dựng hình và đường dẫn (LEADER, MULTILEADER) được giữ nguyên; bảng và trường (FIELD) của AutoCAD giữ nguyên, sửa được; bảng liên kết Excel thành bảng thường (có báo); xref và ảnh được nạp theo đường dẫn đã lưu hoặc cạnh bản vẽ, thiếu file nào thì liệt kê; bảng nhúng OLE bị bỏ qua. Ứng dụng báo rõ và yêu cầu lưu sang file mới.
- Xref và ảnh: ảnh có biên cắt đảo, vùng cắt trên mảng khối (MINSERT) hoặc khối bị nghiêng được hiện nguyên và có báo. File nằm ngoài thư mục bản vẽ hoặc trên mạng chỉ được đọc sau khi bạn đồng ý. Ảnh có cạnh trên 4.096 điểm được hiện ở độ phân giải thấp hơn. AutoCAD chỉ nạp xref là DWG: xref DXF vẫn dùng được trong HeronCAD, nhưng khi gắn hoặc đóng gói bằng ETRANSMIT sẽ có cảnh báo. Chỉ có ở bản desktop.
- Đối tượng dán từ chương trình khác (OLE, ví dụ logo từ Paint) được giữ nguyên khi lưu, cả trong khối; dời, đổi cỡ, xóa được. Ảnh bitmap hiện đúng hình, loại khác hiện khung. Khung luôn nằm ngang và không sửa được nội dung bên trong.
- RECOVER dựng lại DXF dạng chữ bị hỏng theo từng bản ghi. DWG hỏng chỉ cứu được tới mức ODA File Converter còn đọc được, và nó không báo đã vá chỗ nào. ETRANSMIT không sửa được đường dẫn bên trong DWG hay DXF nhị phân được tham chiếu, và sẽ cảnh báo khi điều đó có ảnh hưởng.
- Layout, khung nhìn, tỷ lệ, biên cắt và layer ẩn theo khung được đọc và ghi trong DXF/DWG. Khung nhìn 3D bị bỏ qua và có báo. Trong khung nhìn có hình xoay vẫn vẽ, sửa được như khung thường.
- HeronCAD vẽ trong 2D. Khung nhìn có tên nghiêng trong 3D mở ra đúng chỗ đó nhưng nhìn thẳng từ trên xuống, hệ trục nghiêng trong 3D thì HeronCAD dùng hệ trục gốc; cả hai vẫn được giữ khi lưu. Nền, mặt trời, mặt cắt và kiểu hiển thị của khung nhìn không hiện ra nhưng được giữ khi lưu; riêng kiểu hiển thị chỉ giữ được từ file DWG và DXF 2018. Các ô của tab Model dùng chung một hệ trục. Trợ lý AI luôn làm việc theo tọa độ gốc.
- DWG: đọc và ghi đều cần ODA File Converter (miễn phí, opendesign.com) trên máy để đổi qua DXF; HeronCAD tự gọi, làm trên bản sao. Không cần AutoCAD; AutoCAD chỉ được gọi khi máy không cài ODA. Chỉ có ở bản desktop. Khi ghi, DWG được đọc lại và đếm số đối tượng trước khi thay file.
- Bề rộng nét đa tuyến: PL gõ W (hoặc H là nửa bề rộng), REC gõ W, PE gõ W; sửa được ở bảng thuộc tính, MA chép được. Bề rộng thay đổi trong một đa tuyến thì vẽ nét liền ở phần thuôn, kể cả khi layer dùng nét đứt.
- Kích thước chiều dài cung được lưu đúng loại của AutoCAD, dấu cung chọn trong kiểu kích thước (trước chữ, trên chữ hoặc không ghi). Trong DIMARC, `P` đo một phần cung, `L` thêm đường dẫn (cung trên 90°).
- Kích thước chạy theo hình: chưa bám được vào nét trong bản vẽ tham chiếu. Dời kích thước rời khỏi hình hoặc xóa hình thì mất liên kết và có báo. Khi mở file, kích thước có điểm không còn nằm trên hình được giữ nguyên và kê trong báo cáo mở file.
- DIMBREAK không chạy theo đối tượng dời về sau: hãy gõ lại lệnh. Chỗ ngắt, dấu gập và khung kiểm tra được lưu cho HeronCAD; phần mềm khác hiện chúng cho tới khi nó dựng lại kích thước. Chỗ ngắt làm trong AutoCAD hiện thành nét liền và có báo.
- Mảng liên kết: chỉ có mảng chữ nhật và mảng tròn; mảng theo đường luôn là các bản sao rời. Phần mềm khác thấy mảng này là một khối. MLINE của phần mềm khác thành nhóm đa tuyến, chỗ đã cắt hiện liền (có báo). REGION tạo đa tuyến kín, không phải vùng ACIS.
- XCLIP giữ hoặc bỏ cả dòng chữ theo điểm giữa của nó. Vùng cắt đảo được lưu thành một đa giác có khe. UNITS chỉ có dạng thập phân. SPELL xét cấu tạo âm tiết của từ tiếng Việt có dấu, không cần mạng; không soát tiếng Anh và từ không dấu.
- WIPEOUT: chỉ có cạnh thẳng; vùng che đảo (che mọi thứ ở phía ngoài) bị bỏ qua và có báo.
- Bộ thiết lập layer: màu 24 bit chỉ HeronCAD đọc lại đúng, phần mềm khác thấy màu gần nhất trong 255 màu chuẩn. Chưa lưu thiết lập riêng của từng khung nhìn.
- Chưa có: đường dẫn có nội dung là khối (chỉ giữ nét, bỏ ký hiệu).
- Đọc được DXF dạng chữ và nhị phân; luôn ghi dạng chữ. Kiểu chữ và font của bản gốc được giữ khi lưu; font SHX (kể cả bigfont) được vẽ, in và xuất bằng đúng nét của nó. Font được tìm trong số font bạn đã thêm, cạnh bản vẽ, rồi thư mục Fonts của AutoCAD và Windows; font thiếu được báo khi mở, lệnh FONTS để thêm file font hoặc chọn font thay. Font thay không làm đổi tên font trong file. Chữ dùng font VNI, TCVN3 vẫn đọc được khi thiếu font. Chữ viết dọc đang vẽ thành ngang.
- Spline và elip chưa nối được bằng JOIN; dùng PE để đổi thành đa tuyến trước. FILLET chỉ nối đoạn thẳng, cung với cạnh đầu hoặc cạnh cuối của đa tuyến hở. PEDIT Fit ra các cung có thể lệch nhẹ so với AutoCAD.
- Gạch mặt cắt chạy theo đường bao như AutoCAD (biến HPASSOC, mặc định bật). Gạch mới chỉ tô vành ngoài khi các đường bao lồng nhau, đúng mặc định của AutoCAD; đổi bằng biến HPISLANDDETECTION (0 xen kẽ, 1 vành ngoài, 2 tô kín). Đường bao đang hở thì gạch giữ hình kín gần nhất, khép lại thì theo tiếp. Dời riêng gạch, xóa hoặc phân rã đường bao, hay chép gạch mà không chép đường bao thì mất liên kết, dòng lệnh có báo.
- Bảng (TB) là đối tượng TABLE như AutoCAD: gộp ô, kiểu bảng (TS), căn 9 vị trí, màu, viền, công thức `=Sum(C3:C5)*2`, trường trong ô. Đang gõ công thức thì bấm một ô để chèn địa chỉ của nó; Tổng, Trung bình, Đếm và Ô còn bấm được ô ngay trên bản vẽ, kể cả ô của bảng khác. Công thức hiện ở dạng dễ đọc: `=Table2!D5+2*G3` lấy ô D5 của bảng khác (hộp thoại cho biết đó là bảng nào và xem được trên bản vẽ), `d{=Table2!K7}x8` là chữ xen công thức. Thêm, xóa hàng cột thì địa chỉ ở mọi nơi dời theo, công thức trỏ vòng tròn được báo. Sửa trong hộp thoại (nhấn đúp vào bảng), kéo điểm nắm để đổi bề rộng cột. Bảng bị lật vẫn là bảng và đọc xuôi như AutoCAD; bảng co giãn lệch được ghi thành khối. Bảng `BANG_n` của bản cũ vẫn sửa được và được đổi thành TABLE.
- Trường (FIELD): ngày, tên file, tên layout, người dùng, thuộc tính đối tượng (diện tích, chiều dài, bán kính...), thuộc tính bản vẽ, công thức. Tự tính lại khi mở, lưu, in và RE; riêng ngày giờ chỉ đổi khi dùng UPDATEFIELD. Thuộc tính bản vẽ (DWGPROPS: tiêu đề, tác giả, ghi chú và thuộc tính riêng) được đọc, lưu và dùng trong trường, kể cả trường trong khối; `-DWGPROPS` đặt một thuộc tính từ dòng lệnh hoặc file lệnh. Khi mở, HeronCAD kê các trường trỏ tới thuộc tính không có và giữ nguyên chữ. Trường loại khác (Sheet Set, LISP, thông tin in) giữ chữ đang có và ghi lại nguyên vẹn. Nhấn đúp vào chữ hoặc kích thước để sửa ngay trên bản vẽ, rồi dùng nút Chèn trường, menu chuột phải hoặc Ctrl+F để chèn trường vào chỗ con trỏ; con trỏ đang đứng trong một trường thì lệnh này sửa trường đó. Trong chữ kích thước, `<>` vẫn là số đo, ví dụ `<> (d{=Table1!B3}x8)`. Chữ do trường sinh ra có nền xám, chỉ trên màn hình (FIELDDISPLAY 0 hoặc 1), không in và không xuất ra.

## Đóng góp

Xem [CONTRIBUTING.vi.md](CONTRIBUTING.vi.md). Báo lỗi hoặc đề xuất ở mục Issues.

## Giấy phép

[GPL-3.0](LICENSE) trở lên. PDF được đọc bằng [pdf.js](https://mozilla.github.io/pdf.js/) (Apache 2.0); giấy phép của nó, của font và bộ giải mã đi kèm nằm ở `resources\app.asar\dist\pdfjs`. Được dùng, sửa và phát hành lại; ai phát hành bản sửa đổi thì cũng phải công khai mã theo cùng giấy phép.
