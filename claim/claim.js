/* Claim bar: turns a preview into something an owner can say yes to.
   Works today over text, upgrades to a checkout link the moment one exists.

   To turn on card payment: paste your Square or Wave payment link into
   CONFIG.checkout below. Nothing else changes. Until then, every button
   opens a text message with the business name already filled in. */

(function () {
  "use strict";

  var CONFIG = {
    price: 150,
    phone: "+18287400010",
    phoneDisplay: "828-740-0010",
    checkout: "", // <- Stripe Payment Link for the approved $150 launch (https://buy.stripe.com/...)
    // Only these previews passed QA for the first launch cohort; every other page keeps the text-me button.
    paidSlugs: ["black-mountain-home-and-accents", "cyndees-nail-salon", "merry-wine-market", "mountain-me",
      "emma-bellas-salon", "acme-barber-shop", "cutting-crew", "cutn-up", "tan-and-curl", "kims-cuts"],
    message: "Yes, make my preview live. My business is ",
    headline: "", // optional: "... {name} ... {price} ..."
    sub: "",
    label: "",
    name: ""
  };

  // A page can override the offer before this script loads:
  //   <script>window.BT_CLAIM={price:150,label:"Book my 20 minutes",headline:"..."}</script>
  if (window.BT_CLAIM) {
    for (var k in window.BT_CLAIM) {
      if (Object.prototype.hasOwnProperty.call(window.BT_CLAIM, k)) CONFIG[k] = window.BT_CLAIM[k];
    }
  }

  function slug() {
    var parts = location.pathname.replace(/\/+$/, "").split("/");
    return parts[parts.length - 1] || "preview";
  }

  // The preview's <title> is "<Business> · <headline>".
  function bizName() {
    var t = (document.title || "").split("·")[0].trim();
    return t || "my business";
  }

  function smsHref(name) {
    // ?&body= is the form that works on both iOS and Android.
    return "sms:" + CONFIG.phone + "?&body=" + encodeURIComponent(CONFIG.message + name + ".");
  }

  // Pages with their own offer (grant reports: free walkthrough) set a label and must never get the paid link.
  function paidCheckout() {
    var ok = CONFIG.checkout && !(window.BT_CLAIM && window.BT_CLAIM.label) && CONFIG.paidSlugs.indexOf(slug()) !== -1;
    return ok ? CONFIG.checkout : "";
  }

  // client_reference_id tells Stripe which preview was bought; Stripe holds the price, so the page can't change it.
  function payHref() {
    var c = paidCheckout();
    if (!c) return smsHref(bizName());
    return c + (c.indexOf("?") < 0 ? "?" : "&") + "client_reference_id=" + encodeURIComponent(slug());
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  }

  function close(bar) {
    bar.remove();
    document.body.classList.remove("bt-claim-on");
    document.documentElement.style.removeProperty("--bt-claim-h");
    try { localStorage.setItem("bt-claim-hidden:" + slug(), "1"); } catch (e) {}
  }

  function build() {
    var name = CONFIG.name || bizName();
    var bar = el("div", "");
    bar.id = "bt-claim";
    bar.setAttribute("role", "region");
    bar.setAttribute("aria-label", "This preview is yours");

    var wrap = el("div", "bt-in");

    var txt = el("div", "bt-txt");
    var line = document.createElement("span");
    if (CONFIG.headline) {
      line.textContent = CONFIG.headline
        .replace(/\{name\}/g, name)
        .replace(/\{price\}/g, "$" + CONFIG.price);
    } else {
      var b = el("b", "", "$" + CONFIG.price);
      line.appendChild(document.createTextNode("This is your site, " + name + ". It goes live for "));
      line.appendChild(b);
      line.appendChild(document.createTextNode(", in your name."));
    }
    txt.appendChild(line);
    txt.appendChild(el("span", "bt-sub", CONFIG.sub || "No contract. Your photos, your reviews, your accounts. Cancel the care plan anytime."));

    var acts = el("div", "bt-acts");
    var go = el("a", "bt-go", CONFIG.label || (paidCheckout() ? "Launch this website, $" + CONFIG.price : "Yes, make it live"));
    go.href = payHref();
    var say = el("a", "bt-say", "Ask a question");
    say.href = smsHref(name);
    acts.appendChild(go);
    acts.appendChild(say);

    var x = el("button", "bt-x", "\u00d7");
    x.type = "button";
    x.setAttribute("aria-label", "Hide this bar");
    x.addEventListener("click", function () { close(bar); });

    wrap.appendChild(txt);
    wrap.appendChild(acts);
    wrap.appendChild(x);
    bar.appendChild(wrap);
    document.body.insertBefore(bar, document.body.firstChild);
    document.body.classList.add("bt-claim-on");

    // Reserve exactly the height of the bar so it never covers the page.
    var setH = function () {
      document.documentElement.style.setProperty("--bt-claim-h", bar.offsetHeight + "px");
    };
    setH();
    window.addEventListener("resize", setH, { passive: true });
    if (window.ResizeObserver) new ResizeObserver(setH).observe(bar);
  }

  // Google photo links expire (403). First try fresh photos from Google Places with the Maps key;
  // if that fails, swap the first broken photo for a name card and hide the rest.
  function bizAddress() {
    var a = document.querySelector('a[href*="google.com/maps/dir"]');
    if (a) { var m = /destination=([^&]+)/.exec(a.getAttribute("href")); if (m) { try { return decodeURIComponent(m[1].replace(/\+/g, " ")); } catch (e) {} } }
    return bizName() + ", Black Mountain, NC";
  }
  function loadScript(src) {
    return new Promise(function (ok, bad) { var s = document.createElement("script"); s.src = src; s.async = true; s.onload = ok; s.onerror = bad; document.head.appendChild(s); });
  }
  function freshPhotos() {
    var cacheKey = "bt-photos:" + slug();
    try { var c = JSON.parse(sessionStorage.getItem(cacheKey) || "null"); if (c && c.urls && c.urls.length) return Promise.resolve(c); } catch (e) {}
    return loadScript("../hunt/key.js").then(function () {
      var key = String(window.BEARLY_MAPS_KEY || "").trim();
      if (!key || /PASTE/i.test(key)) throw new Error("no key");
      if (window.google && google.maps && google.maps.importLibrary) return;
      return new Promise(function (ok, bad) {
        window.__btPhotosInit = ok;
        loadScript("https://maps.googleapis.com/maps/api/js?key=" + encodeURIComponent(key) + "&v=weekly&loading=async&callback=__btPhotosInit").catch(bad);
        setTimeout(function () { bad(new Error("timeout")); }, 12000);
      });
    }).then(function () { return google.maps.importLibrary("places"); })
      .then(function (lib) { return lib.Place.searchByText({ textQuery: bizName() + ", " + bizAddress(), fields: ["photos", "displayName"], maxResultCount: 1 }); })
      .then(function (r) {
        var p = r && r.places && r.places[0], ph = (p && p.photos) || [];
        var out = { urls: [], credit: [] };
        ph.slice(0, 10).forEach(function (x) {
          out.urls.push(x.getURI({ maxWidth: 1400, maxHeight: 1400 }));
          (x.authorAttributions || []).forEach(function (a) { if (a.displayName && out.credit.indexOf(a.displayName) < 0) out.credit.push(a.displayName); });
        });
        if (!out.urls.length) throw new Error("no photos");
        try { sessionStorage.setItem(cacheKey, JSON.stringify(out)); } catch (e) {}
        return out;
      });
  }
  function fixPhotos() {
    var imgs = document.querySelectorAll('img[src*="googleusercontent"]');
    if (!imgs.length) return;
    var hero = imgs[0]; // the card always goes where the first photo is, in page order
    function swap(img) {
      if (img.dataset.btFixed) return;
      img.dataset.btFixed = "1";
      img.style.visibility = "";
      var unit = img.closest("picture") || img;
      if (img === hero) {
        var w = img.getAttribute("width"), h = img.getAttribute("height");
        var card = el("div", "", bizName());
        card.style.cssText = "box-sizing:border-box;display:flex;align-items:center;justify-content:center;text-align:center;padding:24px;" +
          "width:100%;height:100%;border-radius:inherit;background:linear-gradient(135deg,#efe7d6,#d9cdb4);" +
          "color:#2b2418;font:600 clamp(1.4rem,3.5vw,2.4rem)/1.15 Georgia,serif;" +
          (w && h ? "aspect-ratio:" + w + "/" + h + ";max-height:70vh;" : "min-height:280px;");
        unit.replaceWith(card);
      } else {
        var box = unit.closest("figure, li") || unit.closest("a") || unit;
        box.style.display = "none";
        // Hide a gallery grid once every item in it is hidden, so no empty padding is left.
        var grid = box.parentElement;
        if (grid && grid !== document.body) {
          var kids = grid.children, shown = 0;
          for (var j = 0; j < kids.length; j++) if (kids[j].style.display !== "none") shown++;
          if (!shown) grid.style.display = "none";
        }
      }
    }
    var list = [].slice.call(imgs);
    // Hide the stale photos while fresh ones load, so no broken-image icons flash.
    list.forEach(function (img) { img.style.visibility = "hidden"; img.removeAttribute("srcset"); });
    freshPhotos().then(function (fp) {
      list.forEach(function (img, i) {
        var u = fp.urls[i];
        if (!u) { swap(img); return; }
        img.dataset.btFresh = "1";
        img.addEventListener("load", function () { img.style.visibility = ""; }, { once: true });
        img.addEventListener("error", function () { swap(img); }, { once: true });
        img.loading = "eager";
        img.src = u;
      });
      if (!document.getElementById("bt-credit")) {
        var c = el("p", "", "Photos from Google Maps" + (fp.credit.length ? " by " + fp.credit.slice(0, 6).join(", ") : "") + ".");
        c.id = "bt-credit";
        c.style.cssText = "text-align:center;font:12px/1.4 system-ui,sans-serif;opacity:.65;margin:18px auto;padding:0 16px;max-width:900px";
        var main = document.querySelector("main") || document.body;
        main.appendChild(c);
      }
    }).catch(function () {
      list.forEach(function (img) {
        if (img.complete && img.naturalWidth === 0) swap(img);
        else if (img.complete) img.style.visibility = "";
        else { img.addEventListener("error", function () { swap(img); }); img.addEventListener("load", function () { img.style.visibility = ""; }); }
      });
    });
  }

  function start() {
    fixPhotos();
    var hidden = false;
    try { hidden = localStorage.getItem("bt-claim-hidden:" + slug()) === "1"; } catch (e) {}
    if (hidden) return;
    // Never render on the main previews list or the claim page itself.
    if (/\/previews\/?$/.test(location.pathname)) return;
    if (location.pathname.indexOf("/claim/") !== -1) return;
    // The grant calendar is not a business preview.
    if (/\/grants\/(index\.html)?$/.test(location.pathname)) return;
    build();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
