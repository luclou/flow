import React from "react";
import { ListView } from "./ListView";

export const InboxView = ({ filter }: { filter?: "today" }) => {
  return (
    <div className="h-full">
      <ListView listId={filter ? null : "inbox"} title={filter === "today" ? "Hoje" : "Entrada"} filter={filter} />
    </div>
  );
}
