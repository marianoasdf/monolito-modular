"use client";

import { useEffect, useState } from "react";

export function HistoryDisclosure({
  title,
  filterActive,
  toolbar,
  children,
}: {
  title: string;
  filterActive: boolean;
  toolbar?: React.ReactNode;
  children: React.ReactNode;
}): React.JSX.Element {
  const [open, setOpen] = useState(filterActive);

  useEffect(() => {
    if (filterActive) setOpen(true);
  }, [filterActive]);

  return (
    <div className="admin-history">
      <div className="admin-history-heading">
        <h3>{title}</h3>
        <button
          aria-expanded={open}
          aria-label={open ? "Ocultar lista" : "Mostrar lista"}
          className="admin-history-filter-toggle"
          type="button"
          onClick={() => setOpen((value) => !value)}
        >
          <svg aria-hidden="true" fill="none" height="14" viewBox="0 0 16 16" width="14">
            <path
              d={open ? "M4 10l4-4 4 4" : "M4 6l4 4 4-4"}
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="1.4"
            />
          </svg>
        </button>
        {toolbar}
      </div>
      {open ? children : null}
    </div>
  );
}
