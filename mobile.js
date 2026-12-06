/* ============================================================
   Mobile edition UI glue
   （音乐由 main.js 统一控制，这里只管提示、全屏和触感反馈）
   ============================================================ */
(function () {
    "use strict";

    const hint = document.getElementById("m-hint");
    const fullscreenBtn = document.getElementById("fullscreen-btn");

    const hideHint = () => {
        if (hint) hint.classList.add("is-hidden");
    };
    if (hint) {
        window.setTimeout(hideHint, 6500);
        window.addEventListener("pointerdown", hideHint, { capture: true, once: true, passive: true });
    }

    if (fullscreenBtn) {
        const supported = Boolean(document.documentElement.requestFullscreen);
        if (!supported) {
            fullscreenBtn.style.display = "none";
        } else {
            fullscreenBtn.addEventListener("click", async () => {
                try {
                    if (document.fullscreenElement) {
                        await document.exitFullscreen();
                    } else {
                        await document.documentElement.requestFullscreen();
                    }
                } catch (err) {
                    /* fullscreen can be rejected by the browser */
                }
            });
            document.addEventListener("fullscreenchange", () => {
                const active = Boolean(document.fullscreenElement);
                fullscreenBtn.classList.toggle("is-on", active);
                fullscreenBtn.setAttribute("aria-pressed", String(active));
            });
        }
    }

    // small tactile confirmation on supported phones
    document.querySelectorAll(".m-btn, .m-wish-fab, #m-sound").forEach((el) => {
        el.addEventListener("pointerdown", () => {
            if (navigator.vibrate) {
                try { navigator.vibrate(4); } catch (err) { /* noop */ }
            }
        }, { passive: true });
    });
})();
