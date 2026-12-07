"use client";

import { useEffect, useRef, useState } from "react";

type SearchSelectProps<T> = {
  items: T[];
  value: string;
  onChange: (value: string) => void;
  getId: (item: T) => string;
  getLabel: (item: T) => string;
  placeholder?: string;
  required?: boolean;
};

export default function SearchSelect<T>({
  items,
  value,
  onChange,
  getId,
  getLabel,
  placeholder,
  required,
}: SearchSelectProps<T>) {
  const seleccionado = items.find((item) => getId(item) === value) ?? null;
  const [texto, setTexto] = useState(seleccionado ? getLabel(seleccionado) : "");
  const [abierto, setAbierto] = useState(false);
  const contenedorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sincroniza el texto visible con el id seleccionado
    setTexto(seleccionado ? getLabel(seleccionado) : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  useEffect(() => {
    function onClickFuera(e: MouseEvent) {
      if (contenedorRef.current && !contenedorRef.current.contains(e.target as Node)) {
        setAbierto(false);
        setTexto(seleccionado ? getLabel(seleccionado) : "");
      }
    }
    document.addEventListener("mousedown", onClickFuera);
    return () => document.removeEventListener("mousedown", onClickFuera);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seleccionado]);

  const filtro = texto.trim().toLowerCase();
  const coincidencias =
    abierto && filtro
      ? items.filter((item) => getLabel(item).toLowerCase().includes(filtro))
      : items;

  function elegir(item: T) {
    onChange(getId(item));
    setTexto(getLabel(item));
    setAbierto(false);
  }

  return (
    <div ref={contenedorRef} style={{ position: "relative" }}>
      <input
        className="input"
        type="text"
        value={texto}
        placeholder={placeholder}
        required={required && !value}
        onFocus={() => setAbierto(true)}
        onChange={(e) => {
          setTexto(e.target.value);
          setAbierto(true);
          if (value) onChange("");
        }}
      />
      {abierto && (
        <div
          className="card"
          style={{
            position: "absolute",
            top: "calc(100% + 4px)",
            left: 0,
            right: 0,
            maxHeight: 240,
            overflowY: "auto",
            zIndex: 20,
            padding: 4,
          }}
        >
          {coincidencias.length === 0 ? (
            <p style={{ padding: 8, color: "var(--muted)", margin: 0 }}>Sin resultados.</p>
          ) : (
            coincidencias.map((item) => (
              <div
                key={getId(item)}
                onClick={() => elegir(item)}
                style={{ padding: "8px 10px", cursor: "pointer", borderRadius: 6 }}
                onMouseDown={(e) => e.preventDefault()}
                className="search-select-opcion"
              >
                {getLabel(item)}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
