// Acompanhamento da auditoria no celular: só lê e mostra. O vínculo vem no QR Code, depois do "#", que não é enviado a nenhum site.
"use strict";
(function () {
  const $ = id => document.getElementById(id), STORE = "auditoria-celular";
  const valid = text => /^[A-Za-z0-9_-]{20,120}\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{22}$/.test(text || "");
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  let link = "", timer = 0, last = "", showing = null, fetchedAt = 0;
  const saved = () => { try { return localStorage.getItem(STORE) || ""; } catch (_) { return ""; } };
  const save = value => { try { if (value) localStorage.setItem(STORE, value); else localStorage.removeItem(STORE); } catch (_) {} };

  function readLink() {
    const hash = location.hash.slice(1);
    if (valid(hash)) { link = hash; save(link); } else link = valid(saved()) ? saved() : "";
    // No iPhone o ícone abre o endereço salvo e não divide a memória com o Safari: o vínculo precisa ficar no endereço e o manifesto sai.
    if (apple) { $("manifest")?.remove(); if (link && !valid(hash)) history.replaceState(null, "", "#" + link); }
    else if (hash) history.replaceState(null, "", location.pathname);
  }

  const decode = text => Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), char => char.charCodeAt(0));
  async function open(key, sealed) {
    const bytes = decode(sealed), secret = await crypto.subtle.importKey("raw", decode(key), "AES-GCM", false, ["decrypt"]);
    return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.subarray(0, 12) }, secret, bytes.subarray(12))));
  }
  const plural = (n, one, many) => n.toLocaleString("pt-BR") + " " + (n === 1 ? one : many);
  const since = seconds => seconds < 90 ? "agora há pouco" : seconds < 5400 ? "há " + Math.round(seconds / 60) + " min" : "há " + plural(Math.round(seconds / 3600), "hora", "horas");

  function status(state, title, text = "", detail = "", percent = null) {
    $("status").dataset.state = state;
    $("title").textContent = title; $("text").textContent = text; $("text").hidden = !text;
    $("detail").textContent = detail; $("detail").hidden = !detail;
    $("bar").hidden = percent === null; $("fill").style.width = (percent || 0) + "%";
  }
  function empty() { $("totals").hidden = $("stores-card").hidden = true; $("age").textContent = ""; }
  const need = () => { empty(); status("wait", "Vincule ao computador", "No app do computador, clique em Vincular celular e aponte a câmera deste celular para o código."); };

  const count = value => Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
  function render(data, age) {
    const late = age > (data.state === "running" ? 300 : 900), checked = count(data.checked), toCheck = count(data.toCheck), total = count(data.total);
    const percent = toCheck ? Math.min(100, Math.floor(checked / toCheck * 100)) : null, progress = toCheck ? checked.toLocaleString("pt-BR") + " de " + plural(toCheck, "venda consultada", "vendas consultadas") + " no CBCF" : "";
    if (late) status("offline", "Sem notícias do computador", "Veja se ele está ligado, com o app aberto e com internet.", total ? "Abaixo, o último andamento recebido." : "", data.state === "running" ? percent : null);
    else if (data.state === "running") status("running", percent === null ? "Auditoria em andamento" : "Em andamento: " + percent + "%", progress, data.minutes ? "Faltam cerca de " + (data.minutes < 90 ? count(data.minutes) + " min" : plural(Math.round(data.minutes / 60), "hora", "horas")) : "", percent);
    else if (data.state === "login") status("login", "O CBCF pediu login", "Vá até o computador, faça o login e clique em Retomar.", progress, percent);
    else if (data.state === "stopped") status("stopped", "A auditoria está parada", "Abra o app no computador para retomar.", progress, percent);
    else if (data.state === "done") status("done", "Auditoria concluída", plural(total, "venda conferida", "vendas conferidas"));
    else status("idle", "Nenhuma auditoria aberta", "Quando uma auditoria começar no computador, ela aparece aqui.");
    $("totals").hidden = !total;
    ["released", "error", "pending"].forEach(key => { $(key).textContent = count(data[key]).toLocaleString("pt-BR"); });
    const stores = Array.isArray(data.stores) ? data.stores : [];
    $("stores-card").hidden = !stores.length;
    $("stores").replaceChildren(...stores.map(store => {
      const line = document.createElement("tr");
      [String(store.name || ""), count(store.released), count(store.error), count(store.pending)].forEach(value => { const cell = document.createElement("td"); cell.textContent = value; line.append(cell); });
      return line;
    }));
    $("age").textContent = "Atualizado " + since(age);
    if (last && last !== data.state && ["login", "stopped", "done"].includes(data.state)) navigator.vibrate?.(200);
    last = data.state;
  }

  async function update() {
    clearTimeout(timer);
    if (!link) { need(); return; }
    if (document.hidden) return; // volta a olhar quando a tela for aberta
    const [place, channel, key] = link.split("."), mine = link;
    let wait = 20000;
    try {
      const response = await fetch("https://script.google.com/macros/s/" + place + "/exec?canal=" + channel, { credentials: "omit", cache: "no-store" }), answer = await response.json();
      if (mine !== link) return;
      if (answer.ok) {
        const data = await open(key, answer.recado);
        if (data.state === "unlinked") { link = ""; save(""); history.replaceState(null, "", location.pathname); need(); $("title").textContent = "Este celular foi desvinculado"; return; }
        showing = { data, age: Number(answer.idade) || 0 }; fetchedAt = Date.now();
        render(showing.data, showing.age);
        if (data.state !== "running") wait = 40000;
      } else if (showing) render(showing.data, showing.age + (Date.now() - fetchedAt) / 1000);
      else { empty(); status("offline", "Sem notícias do computador", "Abra o app no computador. Se ele foi vinculado de novo, leia o código outra vez."); }
    } catch (error) {
      if (mine !== link) return;
      if (error?.name === "OperationError") { empty(); status("offline", "Este vínculo não vale mais", "No computador, clique em Vincular celular e leia o código de novo."); return; }
      if (showing) { render(showing.data, showing.age + (Date.now() - fetchedAt) / 1000); $("age").textContent += " · sem conexão agora"; } else status("offline", "Sem conexão", "Confira a internet do celular.");
    }
    timer = setTimeout(update, wait);
  }

  // Ícone na tela inicial.
  let prompt = null;
  function install() {
    if (standalone || !link) { $("install").hidden = true; return; }
    $("install-text").textContent = apple ? "Para criar um ícone: toque em Compartilhar e em Adicionar à Tela de Início." : prompt ? "Abra com um toque, como um aplicativo." : "Para criar um ícone: abra o menu do navegador e toque em Adicionar à tela inicial.";
    $("install-go").hidden = !prompt; $("install").hidden = false;
  }
  addEventListener("beforeinstallprompt", event => { event.preventDefault(); prompt = event; install(); });
  addEventListener("appinstalled", () => { $("install").hidden = true; });
  $("install-go").addEventListener("click", async () => { await prompt?.prompt(); prompt = null; install(); });

  const start = () => { readLink(); showing = null; last = ""; install(); update(); };
  document.addEventListener("visibilitychange", () => { if (!document.hidden) update(); });
  addEventListener("hashchange", () => { if (valid(location.hash.slice(1)) && location.hash.slice(1) !== link) start(); });
  start();
})();
