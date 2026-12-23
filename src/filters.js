(() => {
  "use strict";

  const filters = document.querySelector(".filters");
  if (!filters) return;

  filters.hidden = false;
  const buttons = [...filters.querySelectorAll("button[data-tag]")];
  const posts = [...document.querySelectorAll(".post")];
  const count = document.querySelector(".archive-count");
  const total = posts.length;

  filters.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-tag]");
    if (!button) return;
    const tag = button.dataset.tag || "";
    buttons.forEach((b) => b.setAttribute("aria-pressed", b === button ? "true" : "false"));
    let shown = 0;
    posts.forEach((post) => {
      const tags = (post.dataset.tags || "").split("|");
      const hidden = Boolean(tag) && !tags.includes(tag);
      post.hidden = hidden;
      if (!hidden) shown += 1;
    });
    if (count) count.textContent = tag ? `${shown} / ${total} 篇` : `共 ${total} 篇`;
  });
})();
