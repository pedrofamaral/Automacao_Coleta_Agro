# Abre o .docx gerado no Word, atualiza o sumário e os campos, salva no formato do Word e exporta PDF.
# Uso: powershell -ExecutionPolicy Bypass -File finalizar_no_word.ps1 <entrada.docx> <saida.docx> <saida.pdf>
param([string]$Entrada, [string]$Saida, [string]$Pdf)

$word = New-Object -ComObject Word.Application
$word.Visible = $false
$word.DisplayAlerts = 0
try {
    $doc = $word.Documents.Open((Resolve-Path $Entrada).Path, $false, $false)
    foreach ($toc in $doc.TablesOfContents) { $toc.Update() }
    $doc.Fields.Update() | Out-Null
    foreach ($toc in $doc.TablesOfContents) { $toc.Update() }  # 2ª passada: números de página finais
    $doc.SaveAs2($Saida, 16)        # 16 = wdFormatDocumentDefault (.docx)
    $doc.ExportAsFixedFormat($Pdf, 17)  # 17 = wdExportFormatPDF
    "paginas: " + $doc.ComputeStatistics(2)
    $doc.Close($false)
}
finally {
    $word.Quit()
}
