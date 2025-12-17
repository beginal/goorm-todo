const API_BASE = "/api";
let currentFolderId = "all"; // "all" | "uncategorized" | number
let currentFilter = "all"; // "all" | "todo" | "memo"
let folderMap = {}; // id -> name

// --- API Helpers ---
function getApiKey() {
  return localStorage.getItem("homeTodoMemoApiKey") || "";
}

function setApiKey(value) {
  localStorage.setItem("homeTodoMemoApiKey", value || "");
  updateApiKeyStatus();
}

function updateApiKeyStatus() {
  const el = document.getElementById("apiKeyStatus");
  const key = getApiKey();
  if (key) {
    el.textContent = "Connected";
    el.parentElement.classList.add("ok");
    el.parentElement.querySelector("i").className = "ph ph-check-circle";
  } else {
    el.textContent = "Key Required";
    el.parentElement.classList.remove("ok");
    el.parentElement.querySelector("i").className = "ph ph-warning-circle";
  }
}

function headers() {
  const key = getApiKey();
  return key ? { "X-API-Key": key } : {};
}

async function apiFetch(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: { ...headers(), ...(options.headers || {}) },
  });
  const contentType = res.headers.get("content-type") || "";
  const body = contentType.includes("application/json") ? await res.json() : await res.text();
  return { res, body };
}

function escapeHtml(value) {
  return (value || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function formatDate(isoStr) {
  if (!isoStr) return "";
  const d = new Date(isoStr);
  return d.toLocaleString("ko-KR", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

// --- State & UI Logic ---


// --- State & UI Logic ---

async function refreshAll() {
  await loadFolders(); // Load folders first to build map
  await loadFeed();
}

async function loadFolders() {
  const { res, body } = await apiFetch("/folders");
  if (!res.ok) return; 
  
  folderMap = {};
  const list = document.getElementById("folderList");
  list.innerHTML = "";
  
  // Populate Sidebar & Map
  body.forEach(f => {
      folderMap[f.id] = f.name;
      
      const btn = document.createElement("button");
      btn.className = `nav-item ${currentFolderId === f.id ? "active" : ""}`;
      btn.innerHTML = `<i class="ph ph-folder"></i> ${escapeHtml(f.name)}`;
      btn.onclick = () => selectFolder(f.id, f.name);
      list.appendChild(btn);
  });

  // Populate Popovers & Defaults
  updatePopovers(body);
}

function updatePopovers(folders) {
  const popovers = [
      { container: "todoFolderPopover", input: "todoFolderInput", btn: "todoFolderBtn" },
      { container: "memoFolderPopover", input: "memoFolderInput", btn: "memoFolderBtn" },
  ];
  
  popovers.forEach(({ container, input: inputId, btn: btnId }) => {
      const pEl = document.getElementById(container);
      pEl.innerHTML = "";
      
      // Default (No folder) option
      const noFolder = createPopoverItem("(폴더 없음)", "", inputId, btnId);
      pEl.appendChild(noFolder);

      folders.forEach(f => {
          const item = createPopoverItem(f.name, f.id, inputId, btnId);
          pEl.appendChild(item);
      });
      
      // Reset Default state
      selectPopoverItem("", inputId, btnId); 
      
      // If currentFolderId is set, try to select it
      if (typeof currentFolderId === "number") {
          selectPopoverItem(currentFolderId, inputId, btnId);
      }
  });
}

function createPopoverItem(name, value, inputId, btnId) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "popover-item";
    btn.innerHTML = value ? `<i class="ph ph-folder"></i> ${escapeHtml(name)}` : `<i class="ph ph-prohibit"></i> ${escapeHtml(name)}`;
    btn.onclick = () => {
        selectPopoverItem(value, inputId, btnId);
        // Close popover
        btn.parentElement.classList.remove("open");
    };
    return btn;
}

function selectPopoverItem(value, inputId, btnId) {
    const input = document.getElementById(inputId);
    const btn = document.getElementById(btnId);
    
    input.value = value;
    
    // Update active state in popover
    const container = btn.parentElement.querySelector(".popover");
    container.querySelectorAll(".popover-item").forEach(el => el.classList.remove("selected"));
    
    // Find item to mark selected (simple generic match)
    // For simplicity, we just rely on updating the icon style
    if (value) {
        btn.classList.add("active");
        btn.title = `폴더: ${folderMap[value] || value}`;
    } else {
        btn.classList.remove("active");
        btn.title = "폴더 선택";
    }
}

function selectFolder(id, name) {
  currentFolderId = id;
  
  // Update UI active state
  document.querySelectorAll(".nav-item").forEach(el => el.classList.remove("active"));
  
  if (id === "all") {
    document.querySelector('[data-folder="all"]')?.classList.add("active");
    document.getElementById("currentViewName").textContent = "모든 항목";
  } else if (id === "uncategorized") {
    document.querySelector('[data-folder="uncategorized"]')?.classList.add("active");
    document.getElementById("currentViewName").textContent = "분류되지 않음";
  } else {
    loadFolders(); 
    document.getElementById("currentViewName").textContent = name || "폴더";
  }
  
  // Sync inputs to this folder
  if (typeof id === "number") {
      selectPopoverItem(id, "todoFolderInput", "todoFolderBtn");
      selectPopoverItem(id, "memoFolderInput", "memoFolderBtn");
  } else {
      selectPopoverItem("", "todoFolderInput", "todoFolderBtn");
      selectPopoverItem("", "memoFolderInput", "memoFolderBtn");
  }

  loadFeed();
}

window.setFilterType = (type) => {
    currentFilter = type;
    loadFeed();
};

async function loadFeed() {
  let query = "?limit=100&"; // Fetch reasonable limit, merge on client
  
  if (currentFolderId === "uncategorized") {
      query += "folder_id=0&";
  } else if (typeof currentFolderId === "number") {
      query += `folder_id=${currentFolderId}&`;
  }
  
  const promises = [];
  
  // Conditionally fetch based on filter
  if (currentFilter === "all" || currentFilter === "todo") {
      promises.push(apiFetch(`/todos${query}`).then(({res, body}) => res.ok ? body.map(i => ({...i, type: 'todo'})) : []));
  }
  if (currentFilter === "all" || currentFilter === "memo") {
      promises.push(apiFetch(`/memos${query}`).then(({res, body}) => res.ok ? body.map(i => ({...i, type: 'memo'})) : []));
  }
  
  const results = await Promise.all(promises);
  let items = results.flat();
  
  // Sort by created_at DESC (Newest first)
  items.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  
  renderFeed(items);
}

// --- Tag Logic ---
let tagConfigMap = {}; // tagName -> colorVar

async function loadTagConfigs() {
    const { res, body } = await apiFetch("/tags/configs");
    if (res.ok) {
        tagConfigMap = {};
        body.forEach(c => tagConfigMap[c.tag_name] = c.color_var);
    }
}

function getTagColor(tagName) {
    if (!tagName) return "transparent";
    // Check custom config first
    if (tagConfigMap[tagName]) {
        return `var(${tagConfigMap[tagName]})`;
    }
    // Fallback hash
    let hash = 0;
    for (let i = 0; i < tagName.length; i++) {
        hash = tagName.charCodeAt(i) + ((hash << 5) - hash);
    }
    const index = Math.abs(hash % 10);
    return `var(--tag-${index})`;
}

async function setTagColor(tagName, colorVar) {
    const { res } = await apiFetch("/tags/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tag_name: tagName, color_var: colorVar })
    });
    if (res.ok) {
        tagConfigMap[tagName] = colorVar;
        loadFeed(); // re-render to apply color
    }
}

function openTagColorPicker(e, tagName) {
    e.stopPropagation();
    
    // Create Popover if not exists or reuse generic one? 
    // Let's create a dynamic one or use a shared hidden one.
    let popover = document.getElementById("tagColorPopover");
    if (!popover) {
        popover = document.createElement("div");
        popover.id = "tagColorPopover";
        popover.className = "popover tag-color-picker";
        document.body.appendChild(popover); // Append to body to avoid clipping? Styles says z-index fix
        
        // Populate colors
        for (let i = 0; i < 10; i++) {
            const circle = document.createElement("div");
            circle.className = "color-circle";
            circle.style.backgroundColor = `var(--tag-${i})`;
            circle.dataset.var = `--tag-${i}`;
            circle.onclick = (evt) => {
                evt.stopPropagation();
                const tName = popover.dataset.targetTag;
                if (tName) setTagColor(tName, circle.dataset.var);
                popover.classList.remove("open");
            };
            popover.appendChild(circle);
        }
    }
    
    // Position
    const rect = e.target.getBoundingClientRect();
    popover.style.top = (rect.bottom + window.scrollY + 5) + "px";
    popover.style.left = (rect.left + window.scrollX) + "px";
    popover.dataset.targetTag = tagName;
    
    // Show
    document.querySelectorAll(".popover").forEach(p => p.classList.remove("open"));
    popover.classList.add("open");
}

// ... inside renderFeed ...
function renderFeed(items) {
    const list = document.getElementById("mainFeed");
    list.innerHTML = "";
    
    if (items.length === 0) {
        list.innerHTML = `<div style="text-align:center; padding: 40px; color: var(--text-muted);">항목이 없습니다.</div>`;
        return;
    }

    items.forEach(item => {
        const div = document.createElement("div");
        div.className = `feed-item ${item.completed ? "completed" : ""}`;
        div.dataset.id = item.id;
        div.dataset.type = item.type;
        
        // Tag Color logic
        const mainTag = (item.tags && item.tags.length > 0) ? item.tags[0] : null;
        if (mainTag) {
            div.style.borderLeftColor = getTagColor(mainTag);
        }

        const folderName = item.folder_id ? folderMap[item.folder_id] : null;
        const folderBadge = folderName ? `<span class="item-folder-badge">${escapeHtml(folderName)}</span>` : "";
        
        // Helper to generate tag HTML
        const renderTags = (tags) => {
            if (!tags || !tags.length) return "";
            return `<span class="item-tags"><i class="ph ph-hash"></i> ` + 
                tags.map(t => `<span class="clickable-tag" onclick="openTagColorPicker(event, '${escapeHtml(t)}')">${escapeHtml(t)}</span>`).join(", ") + 
                `</span>`;
        };

        if (item.type === "todo") {
            const descHtml = item.description ? marked.parse(item.description) : "";
            const tagsHtml = renderTags(item.tags);
            
            div.innerHTML = `
                <input type="checkbox" class="item-check" data-id="${item.id}" ${item.completed ? "checked" : ""}>
                <div class="item-content">
                    <div class="item-header">
                        ${folderBadge}
                        <span class="item-title editable" data-field="title">${escapeHtml(item.title)}</span>
                    </div>
                    <div class="item-body markdown-body editable" data-field="description" data-placeholder="설명 추가...">${descHtml}</div>
                    <div class="item-meta">
                        <span><i class="ph ph-clock"></i> ${formatDate(item.created_at)}</span>
                        ${item.due_at ? `<span><i class="ph ph-calendar-check"></i> ${formatDate(item.due_at)}</span>` : ""}
                        ${tagsHtml}
                    </div>
                </div>
                <button class="icon-btn delete-btn" data-id="${item.id}" data-type="todo"><i class="ph ph-trash"></i></button>
            `;
            div.querySelector(".item-check").addEventListener("change", (e) => toggleTodo(item.id, e.target.checked));
        } else {
            // Memo
            // Unified View: Title is just Line 1 of content.
            const contentHtml = marked.parse(item.content);
            const tagsHtml = renderTags(item.tags);

            div.innerHTML = `
                <div class="item-icon"><i class="ph ph-notepad"></i></div>
                <div class="item-content">
                    <div class="item-header">
                        ${folderBadge}
                        <!-- Title hidden/removed in view -->
                    </div>
                    <div class="item-body markdown-body editable" data-field="content">${contentHtml}</div>
                    <div class="item-meta">
                         <span><i class="ph ph-clock"></i> ${formatDate(item.created_at)}</span>
                         ${tagsHtml}
                    </div>
                </div>
                <button class="icon-btn delete-btn" data-id="${item.id}" data-type="memo"><i class="ph ph-trash"></i></button>
            `;
        }
        
        // Setup Inline Edit
        div.querySelectorAll(".editable").forEach(el => {
            el.addEventListener("click", (e) => {
                if(e.target.tagName === "A") return; // Allow link clicks
                enableInlineEdit(el, item);
            });
        });

        div.querySelector(".delete-btn").addEventListener("click", () => deleteItem(item.id, item.type, item.title || item.content));
        list.appendChild(div);
    });
}

function enableInlineEdit(el, item) {
    if(el.classList.contains("editing")) return;
    el.classList.add("editing");

    const field = el.dataset.field;
    const isTitle = field === "title";
    let rawValue = item[field] || "";
    
    // Create Input
    const input = document.createElement(isTitle ? "input" : "textarea");
    input.className = `inline-edit-input ${isTitle ? "title-input" : ""}`;
    input.value = rawValue;
    if(!isTitle) input.placeholder = el.dataset.placeholder || "";
    
    // Auto resize
    if (!isTitle) {
        input.addEventListener("input", function() {
            this.style.height = 'auto';
            this.style.height = (this.scrollHeight) + 'px';
        });
        // Initial resize
        requestAnimationFrame(() => {
             input.style.height = 'auto';
             input.style.height = (input.scrollHeight) + 'px';
        });
    }

    // Replace content
    const originalContent = el.innerHTML;
    el.innerHTML = "";
    el.appendChild(input);
    input.focus();
    
    // Save/Cancel Logic
    const save = async () => {
        let newValue = input.value.trim();
        
        if ( isTitle && !newValue ) {
             el.innerHTML = originalContent;
             el.classList.remove("editing");
             return;
        }

        if (newValue !== rawValue) {
            const endpoint = item.type === "todo" ? `/todos/${item.id}` : `/memos/${item.id}`;
            let payload = { [field]: newValue || null }; 
            
            // Special Case: Auto-title for memo
            if (item.type === "memo" && field === "content") {
                const lines = newValue.split("\n");
                let newTitle = lines[0].trim().substring(0, 47);
                if(newTitle) payload.title = newTitle;
            }
            // Special Case: Extract tags from Todo Title
            if (item.type === "todo" && field === "title") {
                 const extracted = extractTags(newValue);
                 if (extracted.tags.length > 0) {
                     // We merge with existing tags or replace? Usually replace for simplicity based on edit
                     // But if we edit ONLY title, existing tags might be lost if we overwrite 'tags'.
                     // Let's APPEND new tags found in title to existing? 
                     // Or, just treat tags in title as "new tags to add".
                     // For now, let's just add them.
                     const mergedTags = [...new Set([...(item.tags||[]), ...extracted.tags])];
                     payload.tags = mergedTags;
                     payload.title = extracted.cleanText; // Setup clean title
                 }
            }

            const { res } = await apiFetch(endpoint, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
            });
            
            if (res.ok) {
                loadFeed();
                return;
            } else {
                alert("수정 실패");
            }
        }
        el.innerHTML = originalContent; 
        el.classList.remove("editing");
        loadFeed(); 
    };

    input.addEventListener("blur", save);
    input.addEventListener("keydown", (e) => {
        if (isTitle && e.key === "Enter") {
            e.preventDefault();
            input.blur();
        }
        if (!isTitle && (e.metaKey || e.ctrlKey) && e.key === "Enter") {
             e.preventDefault();
             input.blur();
        }
        if (e.key === "Escape") {
            el.innerHTML = originalContent;
            el.classList.remove("editing");
        }
    });
}

// ... Actions ...

async function createTodo(e) {
  e.preventDefault();
  const form = e.target;
  
  // Tag extraction
  const rawTitle = form.title.value;
  const { cleanText, tags } = extractTags(rawTitle);

  const payload = {
      title: cleanText,
      description: null, 
      folder_id: form.folder_id.value ? parseInt(form.folder_id.value) : null,
      due_at: form.due_at.value || null,
      tags: tags
  };
  
  const { res } = await apiFetch("/todos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
  });
  
  if (res.ok) {
      form.reset();
      selectFolder(currentFolderId, folderMap[currentFolderId]); 
      initDateInputs(); 
      loadFeed();
  }
}

function extractTags(text) {
    const tags = [];
    const cleanText = text.replace(/#([\w가-힣]+)/g, (match, tag) => {
        tags.push(tag);
        return ""; // Remove from title
    }).trim();
    // If title becomes empty, revert or use default?
    return { cleanText: cleanText || text, tags }; 
}

async function createMemo(e) {
  e.preventDefault();
  const form = e.target;
  const tags = (form.tags.value || "").split(" ").map(t => t.trim().replace(/^#/, "")).filter(Boolean);
  const rawContent = form.content.value;
  
  // Extract Title from first line
  const lines = rawContent.split("\n");
  let title = lines[0].trim();
  if (title.length > 50) title = title.substring(0, 47) + "...";
  if (!title) title = "메모";

  const payload = {
      title: title,
      content: rawContent,
      tags: tags,
      folder_id: form.folder_id.value ? parseInt(form.folder_id.value) : null
  };

  const { res } = await apiFetch("/memos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
  });

  if (res.ok) {
      form.reset();
      selectFolder(currentFolderId, folderMap[currentFolderId]); // Restore selection
      loadFeed();
  }
}

async function createFolder(e) {
  e.preventDefault();
  const form = e.target;
  const { res } = await apiFetch("/folders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: form.name.value })
  });
  
  if (res.ok) {
      closeModal("folderModal");
      form.reset();
      loadFolders();
  }
}

function initDateInputs() {
    // Set default date to now? User asked for "today" default usually for due date picker.
    // If we want "due date" to essentially be optional but IF picked it starts at today...
    // The native picker defaults to today when opened usually. 
    // But if we want the VALUE to be today by default, we set it.
    // User: "년도 월 일은 기본적으로는 자동으로 현재 날짜 적어주고..." implies visible default.
    // Since input is hidden, setting value matters if we submit it. 
    // IF we submit it, Todo is due today. Maybe better to leave blank until picked?
    // "달력 아이콘 누르면 달력 폼 떠서 선택 가능하게끔 해줘야해"
    // Let's NOT set value by default to avoid accidental due dates, BUT when picker opens it defaults to today.
}

// --- Event Listeners ---
document.addEventListener("DOMContentLoaded", () => {
  updateApiKeyStatus();
  
  // Top level nav
  document.querySelector('[data-folder="all"]').onclick = () => selectFolder("all", "모든 항목");
  document.querySelector('[data-folder="uncategorized"]').onclick = () => selectFolder("uncategorized", "분류되지 않음");
  
  // Buttons
  document.getElementById("addFolderBtn").onclick = () => openModal("folderModal");
  document.getElementById("configBtn").onclick = () => {
       document.getElementById("apiKeyInput").value = getApiKey();
       openModal("configModal");
  };
  
  // Icon Actions Setup
  setupActionUI();

  // Forms
  document.getElementById("todoInputForm").onsubmit = createTodo;
  document.getElementById("memoInputForm").onsubmit = createMemo;
  document.getElementById("folderForm").onsubmit = createFolder;
  
  // Config
  document.getElementById("saveApiKeyBtn").onclick = () => {
      setApiKey(document.getElementById("apiKeyInput").value.trim());
      closeModal("configModal");
      refreshAll();
  };
  
  // Init
  refreshAll();
});

function setupActionUI() {
    // Todo Date (Flatpickr)
    const todoDateBtn = document.getElementById("todoDateBtn");
    const todoDateInput = document.getElementById("todoDateInput");
    
    // Init Flatpickr
    const fp = flatpickr(todoDateInput, {
        locale: "ko",
        dateFormat: "Y-m-d", // HTML input value format
        disableMobile: "true", // Force custom UI even on mobile for consistency
        onChange: (selectedDates, dateStr, instance) => {
             if(dateStr) {
                 todoDateBtn.classList.add("active");
                 todoDateBtn.title = `마감: ${dateStr}`;
             } else {
                 todoDateBtn.classList.remove("active");
                 todoDateBtn.title = "날짜 선택";
             }
        }
    });
    
    todoDateBtn.onclick = (e) => {
        e.stopPropagation();
        fp.open();
    };
    
    // Popover Toggles
    const togglePopover = (btnId, popoverId) => {
        const btn = document.getElementById(btnId);
        const popover = document.getElementById(popoverId);
        btn.addEventListener("click", (e) => {
             e.stopPropagation();
             const isOpen = popover.classList.contains("open");
             // Close all others
             document.querySelectorAll(".popover").forEach(p => p.classList.remove("open"));
             if (!isOpen) popover.classList.add("open");
        });
    };
    
    togglePopover("todoFolderBtn", "todoFolderPopover");
    togglePopover("memoFolderBtn", "memoFolderPopover");
    
    // Close popovers on click outside
    document.addEventListener("click", () => {
        document.querySelectorAll(".popover").forEach(p => p.classList.remove("open"));
    });
}

function openModal(id) {
  document.getElementById(id).classList.add("open");
}
