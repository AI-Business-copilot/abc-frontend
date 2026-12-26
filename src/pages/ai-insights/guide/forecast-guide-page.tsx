import { BookOpen, ChevronLeft, ChevronRight, Menu, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";

import { AppLayout } from "@/components/layout/app-layout";
import { GUIDE_ARTICLES } from "./guide-content";
import { Callout } from "./guide-parts";
import { flatten, GUIDE_ROOT, GUIDE_TREE, pathTo, resolveId, searchGuide, visibleTree, type GuideNode } from "./guide-tree";
import "./forecast-guide.css";

/**
 * Layer 4: how the forecast and the shop's adjustments are made, as a guide read one article at a time. The table of contents
 * is a tree folded to its parts; the article open is marked and its parents open by themselves, also when a link from the app
 * opens it (`#id`). The article shows "Điều cần biết", its explanation, its own articles as cards, its formulas folded, and the
 * way on: related articles, the previous and the next.
 */
export function ForecastGuidePage() {
  const { hash, pathname } = useLocation();
  const tree = useMemo(() => visibleTree(GUIDE_TREE, (id) => id in GUIDE_ARTICLES), []);
  const order = useMemo(() => flatten(tree), [tree]);
  const current = resolveId(tree, hash);
  const path = current ? pathTo(tree, current) : [];
  const node = path.at(-1) ?? null;
  const [open, setOpen] = useState<Set<string>>(() => new Set(path.slice(0, -1).map((item) => item.id)));
  const [query, setQuery] = useState("");
  const [drawer, setDrawer] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const toc = useRef<HTMLElement>(null);

  // A new article opens at its top, with its parents open in the contents and its entry in view there.
  useEffect(() => {
    setOpen((value) => {
      const parents = pathTo(tree, current ?? "").slice(0, -1).map((item) => item.id);
      return parents.every((id) => value.has(id)) ? value : new Set([...value, ...parents]);
    });
    setDrawer(false);
    top.current?.scrollIntoView?.({ block: "start" });
    toc.current?.querySelector<HTMLElement>("[aria-current='page']")?.scrollIntoView?.({ block: "nearest" });
  }, [current, tree]);

  const toggle = (id: string) => setOpen((value) => {
    const next = new Set(value);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const to = (id: string | null) => ({ pathname, hash: id ? `#${id}` : "" });
  const found = searchGuide(tree, query);
  const at = node ? order.findIndex((item) => item.id === node.id) : -1;
  const previous = at > 0 ? order[at - 1] : null;
  const next = node ? order[at + 1] ?? null : order[0] ?? null;

  const branch = (nodes: GuideNode[], level: number) => (
    <ul className={`fg-tree level-${level}`}>
      {nodes.map((item) => {
        const children = item.children ?? [];
        const expanded = open.has(item.id);
        return (
          <li key={item.id}>
            <div className={`fg-tree-row${item.id === current ? " current" : ""}${path.some((step) => step.id === item.id) ? " in-path" : ""}`}>
              {children.length > 0
                ? <button aria-expanded={expanded} aria-label={`${expanded ? "Thu gọn" : "Mở"} ${item.title}`} className="fg-tree-toggle" onClick={() => toggle(item.id)} type="button">
                    <ChevronRight aria-hidden="true" size={15} />
                  </button>
                : <span className="fg-tree-spacer" />}
              <Link aria-current={item.id === current ? "page" : undefined} onClick={() => children.length && setOpen((value) => new Set([...value, item.id]))} to={to(item.id)}>{item.title}</Link>
            </div>
            {children.length > 0 && expanded && branch(children, level + 1)}
          </li>
        );
      })}
    </ul>
  );

  const article = node ? GUIDE_ARTICLES[node.id] : undefined;
  const children = node?.children ?? (node ? [] : tree);

  return (
    <AppLayout contentClassName="ai-insights-content">
      <main className="bd-page fg-page">
        <header className="ai-header">
          <div className="ai-header-main">
            <h1><BookOpen aria-hidden="true" size={22} /> {GUIDE_ROOT}</h1>
            <p>
              Giải thích cách hệ thống ước tính số bán sắp tới và tự điều chỉnh theo cửa hàng. Mỗi bài có phần <strong>Điều cần biết</strong>,
              phần giải thích và phần <strong>Công thức và tham số</strong> (thu gọn sẵn) cho người muốn kiểm chứng.
              Để quyết định nhập hàng, chỉ cần các thẻ cảnh báo.
            </p>
          </div>
        </header>

        <button aria-expanded={drawer} className="fg-drawer-button" onClick={() => setDrawer((value) => !value)} type="button">
          <Menu aria-hidden="true" size={16} /> Mục lục
        </button>

        <div className="fg-layout">
          <nav aria-label="Mục lục" className={`fg-toc${drawer ? " open" : ""}`} ref={toc}>
            <div className="fg-toc-head">
              <label className="fg-search">
                <Search aria-hidden="true" size={15} />
                <input aria-label="Tìm trong tài liệu" onChange={(event) => setQuery(event.target.value)} placeholder="Tìm trong tài liệu" type="search" value={query} />
              </label>
              <button aria-label="Đóng mục lục" className="fg-drawer-close" onClick={() => setDrawer(false)} type="button"><X aria-hidden="true" size={18} /></button>
            </div>
            {query.trim() ? (
              <section aria-label="Kết quả tìm kiếm" className="fg-results">
                {found.length ? <ul>{found.map((item) => (
                  <li key={item.id}>
                    <Link onClick={() => setQuery("")} to={to(item.id)}>
                      <span>{item.title}</span>
                      <small>{pathTo(tree, item.id).slice(0, -1).map((step) => step.title).join(" › ") || GUIDE_ROOT}</small>
                    </Link>
                  </li>
                ))}</ul> : <p>Không tìm thấy bài phù hợp.</p>}
              </section>
            ) : branch(tree, 1)}
          </nav>

          <div className="fg-main" ref={top}>
            <nav aria-label="Vị trí trong tài liệu" className="fg-crumbs">
              <ol>
                <li>{node ? <Link to={to(null)}>{GUIDE_ROOT}</Link> : <span aria-current="page">{GUIDE_ROOT}</span>}</li>
                {path.slice(0, -1).map((step) => <li key={step.id}><Link to={to(step.id)}>{step.title}</Link></li>)}
              </ol>
            </nav>

            <article aria-labelledby="fg-title" className="fg-article">
              <h2 id="fg-title">{node?.title ?? GUIDE_ROOT}</h2>
              {!node && <p className="fg-lead">Chọn một phần để bắt đầu. Mỗi lần chỉ hiện một bài; mục lục bên trái cho biết bài đang đọc nằm ở đâu.</p>}
              {article?.quick && <Callout kind="know" title="Điều cần biết">{article.quick}</Callout>}
              {article?.body && <div className="fg-prose">{article.body}</div>}

              {children.length > 0 && (
                <section aria-label={node ? `Các bài trong ${node.title}` : "Các phần của tài liệu"} className="fg-cards">
                  {node && article && <h3>Các bài trong phần này</h3>}
                  <ul>{children.map((child) => (
                    <li key={child.id}>
                      <Link to={to(child.id)}>
                        <strong>{child.title}</strong>
                        {GUIDE_ARTICLES[child.id]?.quick ?? (child.children ? <p>{child.children.map((item) => item.title).join(" · ")}</p> : null)}
                        <span className="fg-card-more">Đọc <ChevronRight aria-hidden="true" size={14} /></span>
                      </Link>
                    </li>
                  ))}</ul>
                </section>
              )}

              {article?.formula && (
                <details className="fg-formula-block" key={node?.id}>
                  <summary>Công thức và tham số</summary>
                  <div className="fg-prose">{article.formula}</div>
                </details>
              )}

              {article?.related && (
                <section aria-label="Bài viết liên quan" className="fg-related">
                  <h3>Bài viết liên quan</h3>
                  <ul>{article.related.flatMap((id) => {
                    const target = resolveId(tree, id);
                    const item = target ? pathTo(tree, target).at(-1) : undefined;
                    return item ? [<li key={id}><Link to={to(item.id)}>{item.title}</Link></li>] : [];
                  })}</ul>
                </section>
              )}
            </article>

            <nav aria-label="Bài trước và bài tiếp theo" className="fg-pager">
              {previous || node ? (
                <Link className="prev" to={to(previous?.id ?? null)}>
                  <ChevronLeft aria-hidden="true" size={16} /><span><small>Bài trước</small>{previous?.title ?? GUIDE_ROOT}</span>
                </Link>
              ) : <span />}
              {next && (
                <Link className="next" to={to(next.id)}>
                  <span><small>Bài tiếp theo</small>{next.title}</span><ChevronRight aria-hidden="true" size={16} />
                </Link>
              )}
            </nav>
          </div>
        </div>
      </main>
    </AppLayout>
  );
}
