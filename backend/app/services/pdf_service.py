from datetime import date
from decimal import Decimal
from io import BytesIO
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

ESTADO_GUIA_LABEL = {
    "EN_VENTA": "En venta",
    "PENDIENTE_LIQUIDACION": "Pendiente de liquidación",
    "PARCIALMENTE_LIQUIDADA": "Parcialmente liquidada",
    "LIQUIDADA": "Liquidada",
    "ANULADA": "Anulada",
}


def _dias_transcurridos(fecha: date) -> int:
    return (date.today() - fecha).days


def _rango_texto(desde: date | None, hasta: date | None) -> str:
    if desde and hasta:
        return f"Del {desde.isoformat()} al {hasta.isoformat()}"
    if desde:
        return f"Desde {desde.isoformat()}"
    if hasta:
        return f"Hasta {hasta.isoformat()}"
    return "Todas las fechas"


def generar_pdf_detalle_por_agencia(
    data: dict,
    desde: date | None,
    hasta: date | None,
) -> bytes:
    buffer = BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        topMargin=16 * mm,
        bottomMargin=16 * mm,
        leftMargin=12 * mm,
        rightMargin=12 * mm,
    )

    styles = getSampleStyleSheet()
    titulo_style = ParagraphStyle("titulo", parent=styles["Title"], fontSize=18, spaceAfter=2)
    subtitulo_style = ParagraphStyle(
        "subtitulo", parent=styles["Normal"], fontSize=10, textColor=colors.HexColor("#5b6b8c")
    )
    agencia_style = ParagraphStyle("agencia", parent=styles["Heading2"], fontSize=13, spaceAfter=2)
    cuadro_style = ParagraphStyle("cuadro", parent=styles["Normal"], fontSize=6.5, alignment=1, leading=9)

    elementos = [
        Paragraph("Detalle por agencia", titulo_style),
        Paragraph(f"Rango de fechas: {_rango_texto(desde, hasta)}", subtitulo_style),
        Paragraph(f"Generado el {date.today().isoformat()}", subtitulo_style),
        Spacer(1, 8 * mm),
    ]

    # ==========================
    # Calcular totales por estado (mismas reglas que el dashboard)
    # ==========================

    en_venta = Decimal("0.00")
    proximas = Decimal("0.00")
    vencidas = Decimal("0.00")
    parcial = Decimal("0.00")

    for grupo in data["grupos"]:
        for detalle in grupo["detalles"]:
            dias = _dias_transcurridos(detalle["fecha"])
            monto = detalle["x_estimado"]
            if detalle["estado_guia"] == "PARCIALMENTE_LIQUIDADA":
                parcial += monto
            elif dias > 30:
                vencidas += monto
            elif dias >= 25:
                proximas += monto
            else:
                en_venta += monto

    total_general = data["total_general"]

    cuadros = [
        ("EN VENTA", en_venta, "168264"),
        ("PRÓXIMAS A VENCER (25-30 DÍAS)", proximas, "a3620a"),
        ("VENCIDAS (+30 DÍAS)", vencidas, "b3261e"),
        ("PARCIALMENTE LIQUIDADAS", parcial, "b3261e"),
        ("TOTAL ESTIMADO GENERAL", total_general, "2457c5"),
    ]

    celdas = [
        [
            Paragraph(
                f'{label}<br/><br/><font size=13 color="#{color_hex}"><b>S/ {monto:.2f}</b></font>',
                cuadro_style,
            )
            for label, monto, color_hex in cuadros
        ]
    ]
    tabla_totales = Table(celdas, colWidths=[34.4 * mm] * 5)
    tabla_totales.setStyle(
        TableStyle(
            [
                ("BOX", (0, 0), (-1, -1), 0.6, colors.HexColor("#dfe6f4")),
                ("INNERGRID", (0, 0), (-1, -1), 0.6, colors.HexColor("#dfe6f4")),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("TOPPADDING", (0, 0), (-1, -1), 8),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
                ("LEFTPADDING", (0, 0), (-1, -1), 4),
                ("RIGHTPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    elementos.append(tabla_totales)
    elementos.append(Spacer(1, 10 * mm))

    # ==========================
    # Un cuadro por agencia
    # ==========================

    for grupo in data["grupos"]:
        elementos.append(Paragraph(f'{grupo["agencia_codigo"]} — {grupo["agencia"]}', agencia_style))
        elementos.append(
            Paragraph(f'Total entregado (estimado): S/ {grupo["total_entregado"]:.2f}', subtitulo_style)
        )
        elementos.append(Spacer(1, 2 * mm))

        filas = [["N° Guía", "Fecha", "Producto", "Estado", "Cant.", "P. público", "P. agencia", "50% est."]]
        for detalle in grupo["detalles"]:
            filas.append(
                [
                    detalle["numero_guia"],
                    detalle["fecha"].isoformat(),
                    detalle["producto"],
                    ESTADO_GUIA_LABEL.get(detalle["estado_guia"], detalle["estado_guia"]),
                    f'{detalle["cantidad"]:.0f}',
                    f'S/ {detalle["precio_publico"]:.2f}',
                    f'S/ {detalle["precio_agencia"]:.2f}',
                    f'S/ {detalle["x_estimado"]:.2f}',
                ]
            )

        tabla = Table(
            filas,
            colWidths=[18 * mm, 18 * mm, 38 * mm, 30 * mm, 12 * mm, 20 * mm, 20 * mm, 20 * mm],
            repeatRows=1,
        )
        tabla.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#eef3ff")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#163c96")),
                    ("FONTSIZE", (0, 0), (-1, -1), 8),
                    ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#dfe6f4")),
                    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                    ("ALIGN", (4, 1), (-1, -1), "RIGHT"),
                    ("TOPPADDING", (0, 0), (-1, -1), 4),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ]
            )
        )
        elementos.append(tabla)
        elementos.append(Spacer(1, 8 * mm))

    doc.build(elementos)
    return buffer.getvalue()


ESTADO_LIQUIDACION_LABEL = {
    "LIQUIDADO": "Liquidado",
    "ANULADA": "Anulada",
}

ESTADO_COBRANZA_LABEL = {
    "PENDIENTE": "Pendiente",
    "COBRADO": "Cobrado",
    "ANULADA": "Anulada",
}


ESTADO_GUIA_COLOR = {
    "EN_VENTA": "2457c5",
    "PENDIENTE_LIQUIDACION": "a3620a",
    "PARCIALMENTE_LIQUIDADA": "a3620a",
    "LIQUIDADA": "168264",
    "ANULADA": "b3261e",
}

ESTADO_LIQUIDACION_COLOR = {
    "LIQUIDADO": "168264",
    "ANULADA": "b3261e",
}

ESTADO_COBRANZA_COLOR = {
    "PENDIENTE": "a3620a",
    "COBRADO": "168264",
    "ANULADA": "b3261e",
}


def _tarjetas(celdas_valores: list[tuple[str, str, str]]) -> Table:
    """Replica el stat-grid del frontend: una tarjeta por valor, con el valor en color."""
    styles = getSampleStyleSheet()
    cuadro_style = ParagraphStyle("cuadro", parent=styles["Normal"], fontSize=8, alignment=1, leading=11)
    ancho = 170 * mm / len(celdas_valores)
    celdas = [
        [
            Paragraph(f'{label}<br/><br/><font size=12 color="#{color_hex}"><b>{escape(valor)}</b></font>', cuadro_style)
            for label, valor, color_hex in celdas_valores
        ]
    ]
    tabla = Table(celdas, colWidths=[ancho] * len(celdas_valores))
    tabla.setStyle(
        TableStyle(
            [
                ("BOX", (0, 0), (-1, -1), 0.6, colors.HexColor("#dfe6f4")),
                ("INNERGRID", (0, 0), (-1, -1), 0.6, colors.HexColor("#dfe6f4")),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("TOPPADDING", (0, 0), (-1, -1), 8),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
                ("LEFTPADDING", (0, 0), (-1, -1), 4),
                ("RIGHTPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    return tabla


def generar_pdf_guia(guia) -> bytes:
    buffer = BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        topMargin=16 * mm,
        bottomMargin=16 * mm,
        leftMargin=12 * mm,
        rightMargin=12 * mm,
    )

    styles = getSampleStyleSheet()
    titulo_style = ParagraphStyle("titulo", parent=styles["Title"], fontSize=18, spaceAfter=2)
    subtitulo_style = ParagraphStyle(
        "subtitulo", parent=styles["Normal"], fontSize=10, textColor=colors.HexColor("#5b6b8c")
    )
    observacion_style = ParagraphStyle("observacion", parent=styles["Normal"], fontSize=9)

    estado_label = ESTADO_GUIA_LABEL.get(guia.estado.value, guia.estado.value)
    estado_color = ESTADO_GUIA_COLOR.get(guia.estado.value, "2457c5")

    elementos = [
        Paragraph(f"Guía {escape(guia.numero_guia)}", titulo_style),
        Paragraph(f"Generado el {date.today().isoformat()}", subtitulo_style),
        Spacer(1, 6 * mm),
        _tarjetas(
            [
                ("FECHA", guia.fecha.isoformat(), "2457c5"),
                ("AGENCIA", guia.agencia.nombre, "2457c5"),
                ("ESTADO", estado_label, estado_color),
            ]
        ),
        Spacer(1, 8 * mm),
    ]
    if guia.observacion:
        elementos.append(Paragraph("<b>Observación</b>", observacion_style))
        elementos.append(Paragraph(escape(guia.observacion), observacion_style))
        elementos.append(Spacer(1, 6 * mm))

    seccion_style = ParagraphStyle("seccion", parent=styles["Heading2"], fontSize=13, spaceAfter=6)
    elementos.append(Paragraph("Productos entregados", seccion_style))

    filas = [["Producto", "Cantidad", "Precio público", "% Cobro agencia", "Precio agencia"]]
    for detalle in guia.detalles:
        precio_agencia = (
            detalle.precio * detalle.porcentaje_cobro / Decimal("100")
            if detalle.precio is not None and detalle.porcentaje_cobro is not None
            else None
        )
        filas.append(
            [
                detalle.producto.nombre,
                f"{detalle.cantidad:.0f}",
                f"S/ {detalle.precio:.2f}" if detalle.precio is not None else "—",
                f"{detalle.porcentaje_cobro:.0f}%" if detalle.porcentaje_cobro is not None else "—",
                f"S/ {precio_agencia:.2f}" if precio_agencia is not None else "—",
            ]
        )

    tabla = Table(
        filas,
        colWidths=[55 * mm, 25 * mm, 32 * mm, 32 * mm, 32 * mm],
        repeatRows=1,
    )
    tabla.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#eef3ff")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#163c96")),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#dfe6f4")),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("ALIGN", (1, 1), (-1, -1), "RIGHT"),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    elementos.append(tabla)

    doc.build(elementos)
    return buffer.getvalue()


def generar_pdf_liquidacion(liquidacion, cobranza=None) -> bytes:
    buffer = BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        topMargin=16 * mm,
        bottomMargin=16 * mm,
        leftMargin=12 * mm,
        rightMargin=12 * mm,
    )

    styles = getSampleStyleSheet()
    titulo_style = ParagraphStyle("titulo", parent=styles["Title"], fontSize=18, spaceAfter=2)
    subtitulo_style = ParagraphStyle(
        "subtitulo", parent=styles["Normal"], fontSize=10, textColor=colors.HexColor("#5b6b8c")
    )
    observacion_style = ParagraphStyle("observacion", parent=styles["Normal"], fontSize=9)
    seccion_style = ParagraphStyle("seccion", parent=styles["Heading2"], fontSize=13, spaceAfter=6)

    estado_label = ESTADO_LIQUIDACION_LABEL.get(liquidacion.estado.value, liquidacion.estado.value)
    estado_color = ESTADO_LIQUIDACION_COLOR.get(liquidacion.estado.value, "2457c5")

    tarjetas_valores = [
        ("FECHA", liquidacion.fecha.isoformat(), "2457c5"),
        ("GUÍA", liquidacion.guia.numero_guia, "2457c5"),
        ("ESTADO", estado_label, estado_color),
    ]
    if cobranza:
        cobranza_label = ESTADO_COBRANZA_LABEL.get(cobranza.estado.value, cobranza.estado.value)
        cobranza_color = ESTADO_COBRANZA_COLOR.get(cobranza.estado.value, "2457c5")
        tarjetas_valores.append(("COBRANZA", cobranza_label, cobranza_color))

    elementos = [
        Paragraph(f"Liquidación #{liquidacion.id}", titulo_style),
        Paragraph(f"Generado el {date.today().isoformat()}", subtitulo_style),
        Spacer(1, 6 * mm),
        _tarjetas(tarjetas_valores),
        Spacer(1, 8 * mm),
    ]

    if cobranza:
        elementos.append(Paragraph("<b>Cobranza</b>", observacion_style))
        elementos.append(
            Paragraph(
                f"Total S/ {cobranza.monto:.2f} — Pagado S/ {cobranza.monto_pagado:.2f} — "
                f"Pendiente S/ {cobranza.monto_pendiente:.2f}",
                observacion_style,
            )
        )
        elementos.append(Spacer(1, 6 * mm))

    if liquidacion.observacion:
        elementos.append(Paragraph("<b>Observación</b>", observacion_style))
        elementos.append(Paragraph(escape(liquidacion.observacion), observacion_style))
        elementos.append(Spacer(1, 6 * mm))

    elementos.append(Paragraph("Detalle", seccion_style))

    filas = [
        ["Producto", "Precio público", "Precio agencia", "Cant. entregada", "Vendido", "Devoluciones", "Total"]
    ]
    for detalle in liquidacion.detalles:
        detalle_guia = detalle.detalle_guia
        precio_agencia = (
            detalle_guia.precio * detalle_guia.porcentaje_cobro / Decimal("100")
            if detalle_guia and detalle_guia.precio is not None and detalle_guia.porcentaje_cobro is not None
            else None
        )
        entregado = detalle.cantidad_vendida + detalle.cantidad_devuelta
        filas.append(
            [
                detalle_guia.producto.nombre if detalle_guia else "—",
                f"S/ {detalle_guia.precio:.2f}" if detalle_guia and detalle_guia.precio is not None else "—",
                f"S/ {precio_agencia:.2f}" if precio_agencia is not None else "—",
                f"{entregado:.0f}",
                f"{detalle.cantidad_vendida:.0f}",
                f"{detalle.cantidad_devuelta:.0f}",
                f"S/ {detalle.total:.2f}",
            ]
        )

    tabla = Table(
        filas,
        colWidths=[40 * mm, 24 * mm, 24 * mm, 24 * mm, 18 * mm, 24 * mm, 22 * mm],
        repeatRows=1,
    )
    tabla.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#eef3ff")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#163c96")),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#dfe6f4")),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("ALIGN", (1, 1), (-1, -1), "RIGHT"),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    elementos.append(tabla)

    doc.build(elementos)
    return buffer.getvalue()


def generar_pdf_por_producto(data: list[dict]) -> bytes:
    buffer = BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        topMargin=16 * mm,
        bottomMargin=16 * mm,
        leftMargin=12 * mm,
        rightMargin=12 * mm,
    )

    styles = getSampleStyleSheet()
    titulo_style = ParagraphStyle("titulo", parent=styles["Title"], fontSize=18, spaceAfter=2)
    subtitulo_style = ParagraphStyle(
        "subtitulo", parent=styles["Normal"], fontSize=10, textColor=colors.HexColor("#5b6b8c")
    )

    elementos = [
        Paragraph("Reporte por producto", titulo_style),
        Paragraph(f"Generado el {date.today().isoformat()}", subtitulo_style),
        Spacer(1, 8 * mm),
    ]

    filas = [["Código", "Producto", "Entregado", "Vendido", "% Venta", "Ingresos", "Stock actual"]]
    for item in data:
        filas.append(
            [
                item["codigo"],
                item["producto"],
                f'{item["cantidad_entregada"]:.0f}',
                f'{item["cantidad_vendida"]:.0f}',
                f'{item["porcentaje_venta"]:.0f}%',
                f'S/ {item["ingresos"]:.2f}',
                f'{item["stock_actual"]:.0f}',
            ]
        )

    tabla = Table(
        filas,
        colWidths=[22 * mm, 50 * mm, 22 * mm, 20 * mm, 18 * mm, 24 * mm, 22 * mm],
        repeatRows=1,
    )
    tabla.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#eef3ff")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#163c96")),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#dfe6f4")),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("ALIGN", (2, 1), (-1, -1), "RIGHT"),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    elementos.append(tabla)

    doc.build(elementos)
    return buffer.getvalue()


def generar_pdf_agencias(data: list[dict]) -> bytes:
    buffer = BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        topMargin=16 * mm,
        bottomMargin=16 * mm,
        leftMargin=12 * mm,
        rightMargin=12 * mm,
    )

    styles = getSampleStyleSheet()
    titulo_style = ParagraphStyle("titulo", parent=styles["Title"], fontSize=18, spaceAfter=2)
    subtitulo_style = ParagraphStyle(
        "subtitulo", parent=styles["Normal"], fontSize=10, textColor=colors.HexColor("#5b6b8c")
    )

    elementos = [
        Paragraph("Reporte de agencias", titulo_style),
        Paragraph(f"Generado el {date.today().isoformat()}", subtitulo_style),
        Spacer(1, 8 * mm),
    ]

    filas = [["Código", "Agencia", "Propietario", "Teléfono", "Estado", "Guías totales", "Guías activas"]]
    for item in data:
        filas.append(
            [
                item["codigo"],
                item["agencia"],
                item["propietario"] or "—",
                item["telefono"] or "—",
                "Activa" if item["estado"] == "ACTIVO" else "Inactiva",
                f'{item["total_guias"]:.0f}',
                f'{item["guias_activas"]:.0f}',
            ]
        )

    tabla = Table(
        filas,
        colWidths=[18 * mm, 42 * mm, 32 * mm, 24 * mm, 18 * mm, 22 * mm, 22 * mm],
        repeatRows=1,
    )
    tabla.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#eef3ff")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#163c96")),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#dfe6f4")),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("ALIGN", (5, 1), (-1, -1), "RIGHT"),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    elementos.append(tabla)

    doc.build(elementos)
    return buffer.getvalue()


def generar_pdf_desempeno_agencias(data: list[dict]) -> bytes:
    buffer = BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        topMargin=16 * mm,
        bottomMargin=16 * mm,
        leftMargin=12 * mm,
        rightMargin=12 * mm,
    )

    styles = getSampleStyleSheet()
    titulo_style = ParagraphStyle("titulo", parent=styles["Title"], fontSize=18, spaceAfter=2)
    subtitulo_style = ParagraphStyle(
        "subtitulo", parent=styles["Normal"], fontSize=10, textColor=colors.HexColor("#5b6b8c")
    )

    elementos = [
        Paragraph("Desempeño de agencias", titulo_style),
        Paragraph(f"Generado el {date.today().isoformat()}", subtitulo_style),
        Spacer(1, 8 * mm),
    ]

    filas = [["Código", "Agencia", "Estado", "Guías", "Vendido", "Cobrado", "Deuda pendiente"]]
    for item in data:
        filas.append(
            [
                item["codigo"],
                item["agencia"],
                "Activa" if item["estado"] == "ACTIVO" else "Inactiva",
                f'{item["total_guias"]:.0f}',
                f'S/ {item["total_vendido"]:.2f}',
                f'S/ {item["total_cobrado"]:.2f}',
                f'S/ {item["deuda_pendiente"]:.2f}',
            ]
        )

    tabla = Table(
        filas,
        colWidths=[18 * mm, 40 * mm, 18 * mm, 16 * mm, 26 * mm, 26 * mm, 30 * mm],
        repeatRows=1,
    )
    tabla.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#eef3ff")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#163c96")),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#dfe6f4")),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("ALIGN", (3, 1), (-1, -1), "RIGHT"),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    elementos.append(tabla)

    doc.build(elementos)
    return buffer.getvalue()
