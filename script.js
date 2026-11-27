// Firebase SDK (로그인 및 온라인 랭킹)
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, addDoc, collection, getDocs, query, orderBy, serverTimestamp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const firebaseConfig = {
    apiKey: "AIzaSyBDajvRbYdehGygngZI_VuzHnNhYzn7pcc",
    authDomain: "time-challenge-2bc9a.firebaseapp.com",
    projectId: "time-challenge-2bc9a",
    storageBucket: "time-challenge-2bc9a.firebasestorage.app",
    messagingSenderId: "185078260697",
    appId: "1:185078260697:web:4da91bb5edd2de09a7afc8",
    measurementId: "G-1ZDGPTL66Z"
};

const firebaseApp = initializeApp(firebaseConfig);
const auth = getAuth(firebaseApp);
const db = getFirestore(firebaseApp);
const googleProvider = new GoogleAuthProvider();


// ========================================
// 1. HTML 요소 가져오기
// ========================================

const timer = document.getElementById("timer");
const duration = document.getElementById("duration");

const startBtn = document.getElementById("startBtn");
const retryBtn = document.getElementById("retryBtn");
const resetBtn = document.getElementById("resetBtn");

const gradeTableBtn = document.getElementById("gradeTableBtn");
const gradeModal = document.getElementById("gradeModal");
const closeGradeBtn = document.getElementById("closeGradeBtn");

const historyBtn = document.getElementById("historyBtn");
const historyModal = document.getElementById("historyModal");
const closeHistoryBtn = document.getElementById("closeHistoryBtn");
const historyList = document.getElementById("historyList");

// 키 설정 팝업 요소
const leaderboardBtn = document.getElementById("leaderboardBtn");
const leaderboardModal = document.getElementById("leaderboardModal");
const keySettingsBtn = document.getElementById("keySettingsBtn");
const keySettingsModal = document.getElementById("keySettingsModal");
const closeKeySettingsBtn = document.getElementById("closeKeySettingsBtn");
const keySettingsMessage = document.getElementById("keySettingsMessage");
const allStopMode = document.getElementById("allStopMode");
const resetKeysBtn = document.getElementById("resetKeysBtn");

const keyDisplayButtons = {
    stop: document.getElementById("stopKeyDisplay"),
    ranking: document.getElementById("rankingKeyDisplay"),
    history: document.getElementById("historyKeyDisplay"),
    settings: document.getElementById("settingsKeyDisplay"),
    grade: document.getElementById("gradeKeyDisplay")
};

const message = document.getElementById("message");

const finalTimeDisplay = document.getElementById("finalTime");
const errorDisplay = document.getElementById("error");
const gradeDisplay = document.getElementById("grade");
const gradeRangeDisplay = document.getElementById("gradeRange");
const scoreDisplay = document.getElementById("score");

const celebration = document.getElementById("celebration");
const achievement = document.getElementById("achievement");


// ========================================
// 2. 게임 상태 변수
// ========================================

let startTime = 0;
let targetTime = 0;

let animationId = null;
let playing = false;

let audioContext = null;

let celebrationCanClose = false;
let celebrationTimeout = null;


// 최근 기록은 온라인 랭킹(Firestore)과 분리해 브라우저 localStorage에 저장합니다.
// 로그인 사용자는 Firebase UID별로, 비로그인 사용자는 게스트 기록으로 분리합니다.
function getHistoryStorageKey() {
    return auth.currentUser
        ? `timeChallengeRecords_${auth.currentUser.uid}`
        : "timeChallengeRecords_guest";
}

// 이전 버전의 공용 기록은 게스트 기록으로 한 번만 이전합니다.
function migrateOldHistoryOnce() {
    if (localStorage.getItem("timeChallengeHistoryMigrated")) return;

    const oldRecords = localStorage.getItem("timeChallengeRecords");
    if (oldRecords && !localStorage.getItem("timeChallengeRecords_guest")) {
        localStorage.setItem("timeChallengeRecords_guest", oldRecords);
    }
    localStorage.setItem("timeChallengeHistoryMigrated", "true");
}

migrateOldHistoryOnce();

// 최근 기록 불러오기
let gameRecords = loadRecords();


// ========================================
// 3. 등급 데이터
// ========================================

// 오차 범위는 밀리초 단위

const grades = [
    { name: "PERFECT", maxError: 0, range: "0.000초" },
    { name: "EXCELLENT", maxError: 10, range: "0.001 ~ 0.010초" },
    { name: "GREAT", maxError: 20, range: "0.011 ~ 0.020초" },
    { name: "VERY GOOD", maxError: 40, range: "0.021 ~ 0.040초" },
    { name: "GOOD", maxError: 70, range: "0.041 ~ 0.070초" },
    { name: "NICE", maxError: 100, range: "0.071 ~ 0.100초" },
    { name: "COOL", maxError: 150, range: "0.101 ~ 0.150초" },
    { name: "NOT BAD", maxError: 200, range: "0.151 ~ 0.200초" },
    { name: "SOSO", maxError: 300, range: "0.201 ~ 0.300초" },
    { name: "OKAY", maxError: 500, range: "0.301 ~ 0.500초" },
    { name: "CLOSE", maxError: 750, range: "0.501 ~ 0.750초" },
    { name: "ALMOST", maxError: 1000, range: "0.751 ~ 1.000초" },
    { name: "BAD", maxError: 1500, range: "1.001 ~ 1.500초" },
    { name: "POOP", maxError: 2000, range: "1.501 ~ 2.000초" },
    { name: "TRY AGAIN", maxError: Infinity, range: "2.000초 초과" }
];


// ========================================
// 4. 시간 표시 함수
// ========================================

// 밀리초를 초 단위로 변환
// 소수점 셋째 자리까지 표시

function formatTime(ms) {
    return (Math.round(ms) / 1000).toFixed(3);
}


// ========================================
// 5. 최근 기록 관리
// ========================================

// 브라우저에 저장된 기록 불러오기

function loadRecords() {

    try {
        const savedRecords = localStorage.getItem(getHistoryStorageKey());

        if (!savedRecords) {
            return [];
        }

        const parsedRecords = JSON.parse(savedRecords);

        if (!Array.isArray(parsedRecords)) {
            return [];
        }

        return parsedRecords.slice(0, 10);

    } catch (error) {

        console.error("기록을 불러오지 못했습니다.", error);

        return [];
    }
}


// 새로운 기록 저장

function saveRecord(record) {

    // 가장 최근 기록을 맨 앞에 추가
    gameRecords.unshift(record);

    // 최대 10개까지만 유지
    gameRecords = gameRecords.slice(0, 10);

    try {

        localStorage.setItem(
            getHistoryStorageKey(),
            JSON.stringify(gameRecords)
        );

    } catch (error) {

        console.error("기록을 저장하지 못했습니다.", error);
    }
}


// 최근 기록 화면에 표시

function renderHistory() {

    historyList.replaceChildren();

    // 기록이 없는 경우
    if (gameRecords.length === 0) {

        const row = document.createElement("tr");
        const cell = document.createElement("td");

        cell.colSpan = 4;
        cell.className = "history-empty";
        cell.textContent = "아직 저장된 기록이 없습니다.";

        row.appendChild(cell);
        historyList.appendChild(row);

        return;
    }

    // 저장된 기록을 하나씩 화면에 추가
    gameRecords.forEach((record) => {

        const row = document.createElement("tr");

        const timeCell = document.createElement("td");
        const errorCell = document.createElement("td");
        const scoreCell = document.createElement("td");
        const gradeCell = document.createElement("td");

        timeCell.textContent = record.time + "초";
        errorCell.textContent = record.error;
        scoreCell.textContent = Number(record.score).toLocaleString();
        gradeCell.textContent = record.grade;

        gradeCell.className = "history-grade";

        row.append(
            timeCell,
            errorCell,
            scoreCell,
            gradeCell
        );

        historyList.appendChild(row);
    });
}


// ========================================
// 5-1. 온라인 랭킹 점수 등록
// ========================================

// 온라인 랭킹용 데이터만 Firestore에 저장합니다.
// 개인 최근 기록 화면은 Firestore 데이터를 읽지 않습니다.
async function submitOnlineScore(score, errorMs) {
    const user = auth.currentUser;
    if (!user) return;

    try {
        const profileSnapshot = await getDoc(doc(db, "users", user.uid));
        const nickname = profileSnapshot.exists()
            ? profileSnapshot.data().nickname
            : (user.displayName || "사용자").slice(0, 12);

        await addDoc(collection(db, "scores"), {
            uid: user.uid,
            nickname,
            score: Math.max(0, Math.min(1000, Math.round(score))),
            errorMs: Math.max(0, Math.min(3600000, Math.round(errorMs))),
            achievedAt: serverTimestamp()
        });
    } catch (error) {
        console.error("온라인 랭킹 등록 실패:", error);
        // 온라인 등록 실패가 게임 결과나 개인 기록에 영향을 주지 않습니다.
    }
}

// 로그인 계정이 바뀌면 개인 기록과 계정별 키 설정을 불러옵니다.
onAuthStateChanged(auth, async (user) => {
    gameRecords = loadRecords();
    if (!historyModal.hidden) renderHistory();
    await loadKeySettingsForUser(user);
});


// ========================================
// 5-2. 키 설정 관리
// ========================================

const DEFAULT_KEYS = {
    stop: "Space",
    ranking: "KeyR",
    history: "KeyH",
    settings: "KeyI",
    grade: "KeyT"
};

const KEY_STORAGE_NAME = "timeChallengeKeySettings";
let keyBindings = loadKeySettings();
let allStopEnabled = localStorage.getItem("timeChallengeAllStop") === "true";
let waitingForKeyAction = null;

function validateKeySettings(saved) {
    if (!saved || typeof saved !== "object") return { ...DEFAULT_KEYS };

    const result = { ...DEFAULT_KEYS };
    for (const action of Object.keys(DEFAULT_KEYS)) {
        if (typeof saved[action] === "string" && saved[action]) {
            result[action] = saved[action];
        }
    }

    // 설정값에 중복 키가 들어 있으면 기본값으로 복구합니다.
    const values = Object.values(result);
    return new Set(values).size === values.length ? result : { ...DEFAULT_KEYS };
}

function loadKeySettings() {
    try {
        return validateKeySettings(JSON.parse(localStorage.getItem(KEY_STORAGE_NAME)));
    } catch {
        return { ...DEFAULT_KEYS };
    }
}

// 게스트는 현재 브라우저에 저장하고, 로그인 사용자는 Firebase 계정에도 저장합니다.
// 따라서 로그인한 사용자는 다른 기기에서도 같은 키 설정을 불러올 수 있습니다.
async function loadKeySettingsForUser(user) {
    if (!user) {
        keyBindings = loadKeySettings();
        allStopEnabled = localStorage.getItem("timeChallengeAllStop") === "true";
        updateKeySettingsUI();
        return;
    }

    try {
        const profileRef = doc(db, "users", user.uid);
        const profileSnapshot = await getDoc(profileRef);
        const profile = profileSnapshot.exists() ? profileSnapshot.data() : {};

        if (profile.keySettings) {
            keyBindings = validateKeySettings(profile.keySettings);
            allStopEnabled = profile.allStopEnabled === true;
        } else {
            // 해당 계정에 저장된 설정이 처음이면 이 브라우저의 설정을 계정에 옮깁니다.
            keyBindings = loadKeySettings();
            allStopEnabled = localStorage.getItem("timeChallengeAllStop") === "true";
            await saveKeySettingsToAccount(user, profileRef);
        }

        localStorage.setItem(KEY_STORAGE_NAME, JSON.stringify(keyBindings));
        localStorage.setItem("timeChallengeAllStop", String(allStopEnabled));
        updateKeySettingsUI();
    } catch (error) {
        console.error("계정 키 설정을 불러오지 못했습니다.", error);
        keySettingsMessage.textContent = "계정 설정을 불러오지 못했습니다. 브라우저 저장 설정을 사용합니다.";
    }
}

async function saveKeySettingsToAccount(user = auth.currentUser, profileRef = null) {
    if (!user) return;
    try {
        await setDoc(profileRef || doc(db, "users", user.uid), {
            keySettings: keyBindings,
            allStopEnabled,
            keySettingsUpdatedAt: serverTimestamp()
        }, { merge: true });
    } catch (error) {
        console.error("계정 키 설정 저장 실패:", error);
        keySettingsMessage.textContent = "브라우저에는 저장했지만 계정 저장에 실패했습니다. Firestore 규칙을 확인해주세요.";
    }
}

function saveKeySettings() {
    localStorage.setItem(KEY_STORAGE_NAME, JSON.stringify(keyBindings));
    localStorage.setItem("timeChallengeAllStop", String(allStopEnabled));
    if (auth.currentUser) saveKeySettingsToAccount(auth.currentUser);
}

function getKeyLabel(code) {
    if (code === "Space") return "Space";
    if (code.startsWith("Key")) return code.slice(3);
    if (code.startsWith("Digit")) return code.slice(5);
    if (code.startsWith("Numpad")) return `Num ${code.slice(6)}`;
    const labels = {
        Enter: "Enter", Escape: "Esc", Tab: "Tab",
        ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→",
        Backspace: "Backspace", Delete: "Delete"
    };
    return labels[code] || code;
}

function updateKeySettingsUI() {
    for (const [action, button] of Object.entries(keyDisplayButtons)) {
        if (button) button.textContent = getKeyLabel(keyBindings[action]);
    }
    if (allStopMode) allStopMode.checked = allStopEnabled;
}

function openKeySettings() {
    if (playing || !celebration.hidden) return;
    if (!gradeModal.hidden || !historyModal.hidden || !leaderboardModal.hidden) return;

    waitingForKeyAction = null;
    document.querySelectorAll(".key-capture-btn").forEach(button => {
        button.classList.remove("waiting");
    });
    keySettingsMessage.textContent = "변경할 기능을 선택한 뒤 원하는 키를 누르세요.";
    updateKeySettingsUI();
    keySettingsModal.hidden = false;
}

function closeKeySettings() {
    waitingForKeyAction = null;
    document.querySelectorAll(".key-capture-btn").forEach(button => {
        button.classList.remove("waiting");
    });
    keySettingsModal.hidden = true;
}

function beginKeyCapture(action) {
    if (!Object.prototype.hasOwnProperty.call(keyBindings, action)) return;
    waitingForKeyAction = action;
    document.querySelectorAll(".key-capture-btn").forEach(button => {
        button.classList.toggle("waiting", button.dataset.keyAction === action);
    });
    keySettingsMessage.textContent = "지정할 키를 눌러주세요. 취소하려면 Esc를 누르세요.";
}

function isEditableTarget(target) {
    if (!(target instanceof HTMLElement)) return false;
    if (target === startBtn && playing) return false;
    return target.isContentEditable ||
        ["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(target.tagName);
}

function handleKeySettingsCapture(event) {
    if (!waitingForKeyAction) return false;

    event.preventDefault();
    event.stopPropagation();

    if (event.key === "Escape") {
        waitingForKeyAction = null;
        document.querySelectorAll(".key-capture-btn").forEach(button => {
            button.classList.remove("waiting");
        });
        keySettingsMessage.textContent = "키 지정이 취소되었습니다.";
        return true;
    }

    if (event.repeat || event.ctrlKey || event.altKey || event.metaKey ||
        event.key === "Shift" || event.key === "Control" ||
        event.key === "Alt" || event.key === "Meta" ||
        event.key === " " && event.code !== "Space") {
        keySettingsMessage.textContent = "일반 키를 눌러주세요. 조합 키는 사용할 수 없습니다.";
        return true;
    }

    const code = event.code;
    if (!code || code === "Unidentified") {
        keySettingsMessage.textContent = "이 키는 지정할 수 없습니다. 다른 키를 눌러주세요.";
        return true;
    }

    const duplicateAction = Object.keys(keyBindings).find(action =>
        action !== waitingForKeyAction && keyBindings[action] === code
    );

    if (duplicateAction) {
        const names = {
            stop: "멈추기", ranking: "랭킹",
            history: "최근 기록", settings: "키 설정", grade: "등급표"
        };
        keySettingsMessage.textContent =
            `이미 '${names[duplicateAction]}'에 지정된 키입니다. 다른 키를 선택해주세요.`;
        return true;
    }

    keyBindings[waitingForKeyAction] = code;
    saveKeySettings();
    waitingForKeyAction = null;
    document.querySelectorAll(".key-capture-btn").forEach(button => {
        button.classList.remove("waiting");
    });
    updateKeySettingsUI();
    keySettingsMessage.textContent = "키 설정이 저장되었습니다.";
    return true;
}

// 키 설정창 열기/닫기 및 키 지정 버튼 연결
keySettingsBtn.addEventListener("click", openKeySettings);
closeKeySettingsBtn.addEventListener("click", closeKeySettings);
keySettingsModal.addEventListener("click", event => {
    if (event.target === keySettingsModal) closeKeySettings();
});

document.querySelectorAll(".key-capture-btn").forEach(button => {
    button.addEventListener("click", () => beginKeyCapture(button.dataset.keyAction));
});

allStopMode.addEventListener("change", () => {
    allStopEnabled = allStopMode.checked;
    saveKeySettings();
    keySettingsMessage.textContent = allStopEnabled
        ? "ALL 모드가 켜졌습니다."
        : "ALL 모드가 꺼졌습니다.";
});

resetKeysBtn.addEventListener("click", () => {
    keyBindings = { ...DEFAULT_KEYS };
    allStopEnabled = false;
    saveKeySettings();
    updateKeySettingsUI();
    waitingForKeyAction = null;
    document.querySelectorAll(".key-capture-btn").forEach(button => {
        button.classList.remove("waiting");
    });
    keySettingsMessage.textContent = "기본 키로 초기화했습니다.";
});

updateKeySettingsUI();

// ========================================
// 6. 게임 초기화
// ========================================

// 결과와 PERFECT 축하 화면 초기화

function clearResults() {

    timer.textContent = "0.000";

    finalTimeDisplay.textContent = "-";
    errorDisplay.textContent = "-";
    gradeDisplay.textContent = "-";
    gradeRangeDisplay.textContent = "-";
    scoreDisplay.textContent = "-";

    achievement.hidden = true;

    clearTimeout(celebrationTimeout);

    celebrationTimeout = null;
    celebrationCanClose = false;

    celebration.hidden = true;
}


// 게임 전체를 처음 상태로 되돌림

function resetGame() {

    playing = false;

    if (animationId !== null) {
        cancelAnimationFrame(animationId);
        animationId = null;
    }

    clearResults();

    message.textContent = "게임 시작 버튼을 눌러주세요.";

    // 시작 버튼 원래 상태로 복구
    startBtn.disabled = false;
    startBtn.textContent = "게임 시작";

    duration.disabled = false;

    retryBtn.hidden = true;

    gradeModal.hidden = true;
    historyModal.hidden = true;
    if (typeof leaderboardModal !== "undefined") leaderboardModal.hidden = true;
    if (typeof keySettingsModal !== "undefined") keySettingsModal.hidden = true;
}


// ========================================
// 7. 등급표 팝업
// ========================================

// 등급표 열기

gradeTableBtn.addEventListener("click", () => {

    gradeModal.hidden = false;
});


// 등급표 닫기

closeGradeBtn.addEventListener("click", () => {

    gradeModal.hidden = true;
});


// 팝업 바깥쪽 클릭 시 닫기

gradeModal.addEventListener("click", (event) => {

    if (event.target === gradeModal) {
        gradeModal.hidden = true;
    }
});


// ========================================
// 8. 최근 기록 팝업
// ========================================

// 최근 기록 팝업 열기

function openHistory() {

    // 게임 중이거나 축하 화면이 표시 중이면 열지 않음
    if (playing || !celebration.hidden) return;

    // 등급표가 열려 있으면 열지 않음
    if (!gradeModal.hidden) return;

    renderHistory();

    historyModal.hidden = false;
}


// 기록 버튼을 클릭하거나 터치하면 팝업 열기

historyBtn.addEventListener("click", openHistory);


// 최근 기록 닫기

closeHistoryBtn.addEventListener("click", () => {

    historyModal.hidden = true;
});


// 팝업 바깥쪽 클릭 시 닫기

historyModal.addEventListener("click", (event) => {

    if (event.target === historyModal) {
        historyModal.hidden = true;
    }
});


// ESC 키로 팝업 닫기

document.addEventListener("keydown", (event) => {

    if (event.key === "Escape") {

        gradeModal.hidden = true;
        historyModal.hidden = true;
        leaderboardModal.hidden = true;
        if (!keySettingsModal.hidden) closeKeySettings();
    }
});


// ========================================
// 9. 게임 시작
// ========================================

function startGame() {

    // 이미 게임이 진행 중이면 시작하지 않음
    if (playing) return;

    const inputDuration = Number(duration.value);

    // 입력한 목표 시간 검사
    if (
        !Number.isFinite(inputDuration) ||
        inputDuration < 3 ||
        inputDuration > 3600
    ) {

        alert("3초부터 3600초 사이의 시간을 입력해 주세요.");

        return;
    }

    // 초를 밀리초로 변환
    targetTime = inputDuration * 1000;

    // 이전 결과 초기화
    clearResults();

    // 시작 시간 기록
    startTime = performance.now();

    playing = true;

    message.textContent = "목표 시간에 맞춰 멈추기!";

    // 시작 버튼을 멈추기 버튼으로 변경
    startBtn.disabled = false;
    startBtn.textContent = "멈추기";

    // 목표 시간 변경 방지
    duration.disabled = true;

    retryBtn.hidden = true;

    // 타이머 시작
    updateTimer();
}


// ========================================
// 10. 게임 정지
// ========================================

function stopGame() {

    // 게임 중이 아닐 때는 실행하지 않음
    if (!playing) return;

    // 현재까지 경과한 시간 계산
    const inputTime = performance.now() - startTime;

    // 목표 시간과 실제 입력 시간의 차이
    const error = inputTime - targetTime;

    // 기존 결과 계산 함수 실행
    finishGame(inputTime, error);
}


// 시작 버튼 클릭 시 시작 또는 정지

startBtn.addEventListener("click", () => {

    if (playing) {

        // 게임이 진행 중이면 정지
        stopGame();

    } else {

        // 게임이 진행 중이 아니면 시작
        startGame();
    }
});


// ========================================
// 11. 타이머 업데이트
// ========================================

function updateTimer() {

    if (!playing) return;

    // 현재까지 경과한 시간 계산
    const elapsed = performance.now() - startTime;

    timer.textContent = formatTime(elapsed);

    // 다음 화면 갱신 예약
    animationId = requestAnimationFrame(updateTimer);
}


// ========================================
// 13. 등급 판정
// ========================================

function getGrade(errorMs) {

    for (const grade of grades) {

        if (errorMs <= grade.maxError) {
            return grade;
        }
    }

    return grades[grades.length - 1];
}


// ========================================
// 14. 게임 결과 계산
// ========================================

function finishGame(inputTime, error) {

    playing = false;

    if (animationId !== null) {
        cancelAnimationFrame(animationId);
        animationId = null;
    }

    // 입력 시간을 밀리초 단위로 반올림
    const roundedInputTime = Math.round(inputTime);

    // 오차의 절댓값을 먼저 반올림
    const errorMs = Math.round(Math.abs(error));

    // 반올림된 오차를 초로 변환
    const displayedError = errorMs / 1000;

    // 실제 오차 방향에 따라 부호 결정
    const sign = error > 0 ? "+" : error < 0 ? "-" : "";

    // 최종 시간 표시
    timer.textContent = formatTime(roundedInputTime);
    finalTimeDisplay.textContent = formatTime(roundedInputTime);

    // 오차 표시
    errorDisplay.textContent =
        `${sign}${displayedError.toFixed(3)}초`;

    // 등급 판정
    const grade = getGrade(errorMs);

    gradeDisplay.textContent = grade.name;
    gradeRangeDisplay.textContent = grade.range;

    // 점수 계산
    const score = Math.round(
        1000 * Math.pow(0.5, errorMs / 100)
    );

    scoreDisplay.textContent = score;

    // 최근 기록 저장
    saveRecord({

        time: formatTime(roundedInputTime),

        error: `${sign}${displayedError.toFixed(3)}초`,

        score: score,

        grade: grade.name
    });

    // 로그인한 사용자만 온라인 랭킹에 기록 등록
    submitOnlineScore(score, errorMs);

    // PERFECT인 경우
    if (grade.name === "PERFECT") {

        message.textContent = "완벽한 타이밍!";

        achievement.hidden = false;
        achievement.textContent = "👑 타이밍의 왕! 👑";

        celebrate();

    } else {

        achievement.hidden = true;

        // 빠르게 눌렀는지 늦게 눌렀는지 표시
        message.textContent = error < 0
            ? "목표 시간보다 일찍 눌렀습니다."
            : "목표 시간보다 늦게 눌렀습니다.";

        // 등급에 맞는 효과음 재생
        playGradeSound(grade.name);
    }

    // 게임 종료 후 시작 버튼 원래 상태로 복구
    startBtn.disabled = false;
    startBtn.textContent = "게임 시작";

    duration.disabled = false;

    retryBtn.hidden = false;
}


// ========================================
// 15. 등급별 효과음
// ========================================

function playGradeSound(gradeName) {

    const AudioContextClass =
        window.AudioContext || window.webkitAudioContext;

    if (!AudioContextClass) return;

    if (!audioContext) {
        audioContext = new AudioContextClass();
    }

    if (audioContext.state === "suspended") {
        audioContext.resume();
    }

    // 등급별 음계 설정
    const soundPatterns = {

        "EXCELLENT": [1046.50, 1318.51],
        "GREAT": [987.77, 1174.66],
        "VERY GOOD": [880.00, 1046.50],
        "GOOD": [783.99, 987.77],
        "NICE": [739.99, 880.00],
        "COOL": [698.46, 783.99],
        "NOT BAD": [659.25, 783.99],
        "SOSO": [587.33, 698.46],
        "OKAY": [523.25, 659.25],
        "CLOSE": [493.88, 587.33],
        "ALMOST": [440.00, 523.25],
        "BAD": [392.00, 349.23],
        "POOP": [329.63, 293.66],
        "TRY AGAIN": [261.63, 196.00]
    };

    const notes = soundPatterns[gradeName];

    if (!notes) return;

    const start = audioContext.currentTime;

    // 낮은 등급은 sawtooth 음색 사용
    const type =
        ["BAD", "POOP", "TRY AGAIN"].includes(gradeName)
            ? "sawtooth"
            : "triangle";

    notes.forEach((frequency, index) => {

        const oscillator = audioContext.createOscillator();
        const gain = audioContext.createGain();

        oscillator.frequency.value = frequency;
        oscillator.type = type;

        const noteStart = start + index * 0.13;

        gain.gain.setValueAtTime(0.001, noteStart);

        gain.gain.exponentialRampToValueAtTime(
            0.12,
            noteStart + 0.02
        );

        gain.gain.exponentialRampToValueAtTime(
            0.001,
            noteStart + 0.22
        );

        oscillator.connect(gain);
        gain.connect(audioContext.destination);

        oscillator.start(noteStart);
        oscillator.stop(noteStart + 0.23);
    });
}


// ========================================
// 16. PERFECT 축하 효과
// ========================================

function celebrate() {

    celebration.hidden = false;

    celebrationCanClose = false;

    const celebrationMessage =
        celebration.querySelector("p");

    celebrationMessage.textContent = "완벽한 타이밍!";

    clearTimeout(celebrationTimeout);

    // 3초 후 축하 화면을 닫을 수 있도록 설정
    celebrationTimeout = setTimeout(() => {

        celebrationCanClose = true;

        celebrationMessage.textContent =
            "아무 곳이나 클릭하여 닫기";

    }, 3000);


    // PERFECT 전용 효과음
    const AudioContextClass =
        window.AudioContext || window.webkitAudioContext;

    if (!AudioContextClass) return;

    if (!audioContext) {
        audioContext = new AudioContextClass();
    }

    if (audioContext.state === "suspended") {
        audioContext.resume();
    }

    // 밝은 상승 음계
    const notes = [
        523.25,
        659.25,
        783.99,
        1046.50,
        1318.51
    ];

    notes.forEach((frequency, index) => {

        const oscillator = audioContext.createOscillator();
        const gain = audioContext.createGain();

        oscillator.frequency.value = frequency;
        oscillator.type = "triangle";

        const time = audioContext.currentTime + index * 0.14;

        gain.gain.setValueAtTime(0.001, time);

        gain.gain.exponentialRampToValueAtTime(
            0.16,
            time + 0.02
        );

        gain.gain.exponentialRampToValueAtTime(
            0.001,
            time + 0.35
        );

        oscillator.connect(gain);
        gain.connect(audioContext.destination);

        oscillator.start(time);
        oscillator.stop(time + 0.36);
    });
}


// 축하 화면 클릭 시 닫기

celebration.addEventListener("click", (event) => {

    event.stopPropagation();

    // 3초가 지나기 전에는 닫히지 않음
    if (!celebrationCanClose) return;

    clearTimeout(celebrationTimeout);

    celebrationTimeout = null;
    celebrationCanClose = false;

    // 축하 화면만 닫고 결과는 유지
    celebration.hidden = true;
});


// ========================================
// 17. 다시 도전하기
// ========================================

// 다시 도전하기 버튼

retryBtn.addEventListener("click", resetGame);


// ========================================
// 19. 상단 다시하기 버튼
// ========================================

resetBtn.addEventListener("click", resetGame);


// ========================================
// 19-1. 키보드 단축키
// ========================================

document.addEventListener("keydown", event => {
    // 키 설정에서 키를 입력하는 중이면 단축키 대신 키 지정 처리
    if (!keySettingsModal.hidden && handleKeySettingsCapture(event)) return;

    // 입력창이나 버튼을 조작하는 중에는 게임 단축키를 실행하지 않음
    if (isEditableTarget(event.target)) return;

    // 조합 키, 반복 입력은 단축키로 처리하지 않음
    if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;

    // 모달이 열려 있을 때는 게임 단축키를 실행하지 않음
    const anyModalOpen = !gradeModal.hidden || !historyModal.hidden ||
        !leaderboardModal.hidden || !keySettingsModal.hidden;
    if (anyModalOpen) return;

    // 설정된 기능 키
    if (event.code === keyBindings.settings) {
        event.preventDefault();
        openKeySettings();
        return;
    }

    if (event.code === keyBindings.grade) {
        event.preventDefault();
        if (!playing && celebration.hidden) gradeTableBtn.click();
        return;
    }

    if (event.code === keyBindings.ranking) {
        event.preventDefault();
        if (!playing && celebration.hidden) leaderboardBtn.click();
        return;
    }

    if (event.code === keyBindings.history) {
        event.preventDefault();
        openHistory();
        return;
    }

    // 게임이 진행 중일 때만 멈추기 키 작동
    if (playing) {
        if (event.code === keyBindings.stop) {
            event.preventDefault();
            stopGame();
            return;
        }

        // ALL 모드: 다른 기능에 할당되지 않은 키는 멈추기로 처리
        if (allStopEnabled && event.code && event.code !== "Escape" &&
            (event.key.length === 1 || event.code === "Space")) {
            const assignedOtherKeys = [
                keyBindings.ranking,
                keyBindings.history,
                keyBindings.settings,
                keyBindings.grade
            ];
            if (!assignedOtherKeys.includes(event.code)) {
                event.preventDefault();
                stopGame();
            }
        }
    }
});

// ========================================
// 20. 페이지 최초 실행
// ========================================

// 페이지가 열리면 게임 초기화

resetGame();

// 최근 기록 화면 준비

renderHistory();
