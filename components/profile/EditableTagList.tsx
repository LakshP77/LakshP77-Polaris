import { useState } from "react";

type EditableTagListProps = {
  items: string[];
  onChange: (items: string[]) => void;
  label: string;
};

export function EditableTagList({ items, onChange, label }: EditableTagListProps) {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");

  function addItem() {
    const trimmed = value.trim();

    if (!trimmed) {
      setError("Enter a value before adding it.");
      return;
    }

    if (items.some((item) => item.toLocaleLowerCase() === trimmed.toLocaleLowerCase())) {
      setError("That item is already in the list.");
      return;
    }

    onChange([...items, trimmed]);
    setValue("");
    setError("");
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {items.map((item) => (
          <span key={item} className="flex items-center gap-2 rounded-full bg-white/10 px-3 py-2 text-sm">
            {item}
            <button type="button" onClick={() => onChange(items.filter((current) => current !== item))} aria-label={`Remove ${item}`} className="text-gray-400 hover:text-white">
              ×
            </button>
          </span>
        ))}
      </div>
      <div className="mt-3 flex gap-2">
        <input
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              addItem();
            }
          }}
          aria-label={`Add ${label}`}
          placeholder={`Add ${label}`}
          className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/20 px-3 py-2 outline-none focus:border-white/30"
        />
        <button type="button" onClick={addItem} className="rounded-xl border border-white/20 px-4 py-2 font-semibold">Add</button>
      </div>
      {error && <p className="mt-2 text-sm text-red-300">{error}</p>}
    </div>
  );
}
