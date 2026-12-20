# Caro Arena — Online Multiplayer & Self-Learning Minimax AI

Ứng dụng web chơi **Cờ Caro (Gomoku / Caro Việt Nam)** thời gian thực hỗ trợ **đấu Online nhiều người chơi (PvP)** qua WebSocket STOMP và **đấu với máy tính (PvE)** sử dụng thuật toán **Minimax + Alpha-Beta Pruning + Zobrist Transposition Table + Tự học từ trận thua**, thiết kế theo phong cách **ASUS ROG Cyber-Gaming**.

---

## Tính năng nổi bật

### 1. Chế độ Online Multiplayer (PvP) & Best-of-3
- **Thể thức 3 Hiệp Thắng 2 (Best-of-3)**: Hiển thị bảng tỉ số trực tiếp (`HIỆP 1/3 • X — O`), ai thắng 2 hiệp trước vô địch chung cuộc ngay; hòa điểm sau 2 hiệp sẽ phân định ở hiệp 3.
- **Tìm trận nhanh (Quick Match)** & **Tạo / Tham gia phòng** với mã phòng 6 ký tự, hỗ trợ **mật khẩu bảo vệ phòng** và danh sách phòng công khai tự động cập nhật.
- **Chế độ 2 người (`X` vs `O`) & 3 người (`X` - `O` - `Y`)** trên cùng bàn cờ.
- **Tùy chỉnh bàn cờ & luật chơi**:
  - Kích thước: `15×15`, `20×20`, `25×25` (tự động co giãn vừa khít màn hình, không cần cuộn dọc).
  - Thời gian mỗi lượt: `30s`, `60s`, `90s`, `120s` (đồng hồ đếm ngược chuẩn xác phía **Server** bằng `ScheduledExecutorService`).
  - Luật **Chặn 2 đầu** (Caro Việt Nam) hoặc **5 quân tự do** (kèm thông báo rõ ràng khi bị chặn 2 đầu).
- **Tương tác trong trận đấu**:
  - **Chat trực tiếp** trong phòng đấu kèm các câu chat nhanh và thông báo hệ thống.
  - **Xin đi lại (Undo)**, **Cầu hòa**, **Xin thua**, và **Yêu cầu chơi lại (Rematch)** có xác nhận hai phía.
  - **Chế độ Khán giả (Spectator)** hiển thị icon con mắt và số lượng người đang xem theo thời gian thực.
  - **Xem lại trận đấu (Replay)** từng nước đi ngay sau khi kết thúc trận.

### 2. Chế độ Đấu với AI (PvE) — 4 Cấp Độ Nâng Cấp & Khán giả xem AI
- **Dễ (`easy`)**: Không còn đánh ngẫu nhiên mù — biết chốt thắng 5, chặn thua 5 và chọn trong Top 4 ô hợp lý nhất quanh trận địa.
- **Trung bình (`medium`)**: Phân tích đầy đủ cả **Jump-4 (`XX_XX`, `X_XXX`)**, **Jump-3 (`X_XX`)**, **Fork (`4-3`, `đôi 3`)** và ưu tiên kiểm soát trung tâm.
- **Khó (`hard`)**: Khai cuộc kiểu cao thủ, chặn tức thì **Live-4 / Fork**, đánh giá **Top 16 ô nóng nhất** và chạy **Iterative Deepening Alpha-Beta** tới độ sâu `4` (`380ms`) trên trình duyệt.
- **Siêu Cấp Pro / Ultimate (`ultimate`)** — Xử lý trên **Backend Java 21** (`POST /api/ai/move`, ngân sách `520ms`):
  - **Tự học nhanh & sâu với chuẩn hóa đối xứng D4 (`POST /api/ai/learn` + bảng `AiLesson` PostgreSQL)**: Mỗi khi AI thua, hệ thống trích xuất kép mẫu hình **`5×5` + `7×7`** quanh 6 nước ngoặt cuối cùng, chuẩn hóa theo 8 phép xoay/lật (D4) để nhận diện bẫy ở **mọi hướng và mọi vị trí** ngay từ trận kế tiếp.
  - **Lối đánh rát & chính xác**: Khai cuộc cao thủ, **Zobrist Hashing 64-bit**, **Iterative Deepening Alpha-Beta** (tối đa độ sâu `5`), **VCF depth `8`** có sắp xếp nhánh, **chặn & phản công Fork**, đánh giá **Top 18 ô nóng nhất** và tự động tăng độ rát khi đang có chuỗi thua.
- **Khán giả & Chat khi đấu AI**: Mọi trận đấu AI đều phát trực tiếp lên danh sách phòng (`POST /api/rooms/create-ai` + `/app/ai.sync`) để người khác bấm **Xem (`Eye`)** và **Chat** trực tiếp cùng người chơi; hỗ trợ thể thức **Best-of-3**, **Gợi ý (Hint)**, **Đi lại (Undo)** và **Replay**.

### 3. Hệ thống Elo, Thống kê & Giao diện ASUS ROG Cyber-Gaming
- **Tính điểm Elo chuẩn (`K = 32`)**: Tự động tính xác suất thắng kỳ vọng theo chênh lệch Elo (hỗ trợ cả 2P & 3P) và phân hạng danh hiệu (`Grandmaster`, `Master`, `Diamond`, `Challenger`).
- **Dashboard phân tích 4 chế độ (Recharts)**:
  - **PvP W/D/L** (BarChart gradient) & **Tỉ lệ thắng (%)** (AreaChart).
  - **Đấu với AI**: Biểu đồ cột Thắng/Hòa/Thua theo 4 cấp độ kết hợp **Donut PieChart** tổng quan.
  - **Radar ROG (`RadarChart`)**: Đối chiếu trực tiếp 5 chỉ số giữa **Người chơi** và **Caro AI** (*Nhãn quan chiến thuật*, *Tỉ lệ đọc trận*, *Tốc độ ra đòn*, *Bản lĩnh đối đầu*, *Tỉ lệ thắng*).
- **Giao diện ASUS ROG & Hiệu ứng động**:
  - Sảnh chính 1 màn hình không cuộn, góc vát mecha (`clip-path`), phối màu Đỏ Crimson (`#ff003c`) + Neon Cyan (`#00f0ff`), nền Cyber-Grid động và hoạt hình **Người vs Ultimate AI** đấu trí trực quan.
  - Quân cờ `X`, `O`, `Y` vẽ bằng **SVG hình học**, điểm sao (Hoshi/Tengen) và hệ tọa độ bàn cờ; CSS tách riêng theo từng component (`Lobby.css`, `Board.css`, `ChatBox.css`, `GameArena.css`), 100% icon web `lucide-react`.

---

## Công nghệ sử dụng

| Thành phần | Công nghệ |
|---|---|
| **Frontend** | React 19, React Router DOM 7, Vite 8, Axios, `@stomp/stompjs`, `sockjs-client`, `lucide-react`, `recharts`, `react-confetti` |
| **Backend** | Java 21, Spring Boot 4.1, Spring Web, Spring WebSocket (STOMP/SockJS), Spring Data JPA, Spring Scheduling, Lombok |
| **Database** | PostgreSQL (`Player`, `MatchHistory`, `AiLesson`) |
| **AI Engine** | Backend Ultimate AI (Zobrist Alpha-Beta + VCF + Jump-4/3 + Self-Learning `AiLesson`) & Local Minimax |

---

## Cấu trúc thư mục

```text
online-caro/
├── caro-backend/                  # Spring Boot Server (REST API + WebSocket)
│   └── src/
│       ├── main/java/com/carogame/backend/
│       │   ├── config/            # Cấu hình WebSocket STOMP
│       │   ├── controller/        # GameController, RoomController, StatsController, AiController
│       │   ├── dto/               # CreateRoomRequest, MoveMessage, ChatMessage, PlayerActionMessage...
│       │   ├── entity/            # Player, MatchHistory, AiLesson (JPA)
│       │   ├── model/             # Room (Best-of-3, AI live room, moveHistory)
│       │   ├── repository/        # PlayerRepository, MatchHistoryRepository, AiLessonRepository
│       │   ├── service/           # CaroAIService, GameLogicService, RoomService, RoomTimerService, GameHistoryService
│       │   └── websocket/         # WebSocketEventListener
│       └── test/java/...          # Unit Tests (CaroAIServiceTest, GameLogicServiceTest, RoomServiceTest)
└── caro-frontend/                 # React + Vite Client
    └── src/
        ├── ai/                    # caroAI.js (Local Minimax + Alpha-Beta + Transposition)
        ├── components/            # Lobby (+Lobby.css), Game, AIGame (+GameArena.css), Board (+Board.css), ChatBox (+ChatBox.css)
        ├── services/              # api.js (Axios)
        ├── utils/                 # sound.js (Web Audio API)
        ├── App.jsx                # Routing (/ , /room/:roomId , /ai) & per-tab sessionStorage
        └── config.js              # Cấu hình URL Backend / WebSocket
```

---

## Hướng dẫn cài đặt và chạy dự án

### Yêu cầu môi trường
- **Java 21+**
- **Node.js 18+** & **npm**
- **PostgreSQL** (tạo database tên `caro_db`)

### 1. Chạy Backend
```bash
cd caro-backend
```
Cấu hình kết nối PostgreSQL trong `src/main/resources/application.properties` (hoặc đặt biến môi trường `DB_URL`, `DB_USER`, `DB_PASSWORD`):
```properties
spring.datasource.url=jdbc:postgresql://localhost:5432/caro_db
spring.datasource.username=postgres
spring.datasource.password=12345
```
Khởi chạy server:
```bash
./mvnw spring-boot:run
```
*(Trên Windows dùng `.\mvnw.cmd spring-boot:run`)* — Server chạy tại `http://localhost:8080`.

### 2. Chạy Frontend
```bash
cd caro-frontend
npm install
npm run dev
```
Truy cập ứng dụng tại `http://localhost:5173`.

### 3. Chạy kiểm thử (Tests & Lint)
```bash
# Backend unit tests
cd caro-backend
.\mvnw.cmd test "-Dtest=CaroAIServiceTest,GameLogicServiceTest,RoomServiceTest"

# Frontend lint & production build
cd caro-frontend
npm run lint
npm run build
```

---

## Giấy phép
Dự án được phát hành theo giấy phép **GNU General Public License v3.0** — xem chi tiết tại file [LICENSE](LICENSE).
