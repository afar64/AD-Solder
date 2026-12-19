Procedure TSolderForm.SheetChange(Sender : TObject);
Var
    I : Integer;
Begin
    If Busy Or (Not Ready) Then Exit;
    I := SolderForm.SheetBox.ItemIndex;
    If (I < 0) Or (I >= Sheets.Count) Then Exit;
    ShowSheet(Sheets.Strings[I]);
End;

Procedure TSolderForm.ProbeSchClick(Sender : TObject);
Var
    Sheet : ISch_Document;
    It : ISch_Iterator;
    Part : ISch_Component;
    N, Hits : Integer;
    Path, Found : String;
Begin
    If (SolderForm.SheetBox.ItemIndex < 0) Or (Not Ready) Then Exit;
    Path := Sheets.Strings[SolderForm.SheetBox.ItemIndex];
    If Not ShowSheet(Path) Then Exit;
    Sheet := SchServer.GetCurrentSchDocument;
    It := Sheet.SchIterator_Create;
    It.AddFilter_ObjectSet(MkSet(eSchComponent));
    Hits := 0;
    Found := '';
    Try
        Part := It.FirstSchObject;
        While Part <> Nil Do
        Begin
            If Part.Selection Then
            Begin
                For N := 0 To RefList.Count-1 Do
                    If Linked(N,Part) Then
                        If (SourceSheet(N) = Path) Or (SourceSheet(N) = '') Then
                        Begin
                            If Found <> RefList.Strings[N] Then Inc(Hits);
                            Found := RefList.Strings[N];
                        End;
            End;
            Part := It.NextSchObject;
        End;
    Finally
        Sheet.SchIterator_Destroy(It);
    End;
    If Hits <> 1 Then
    Begin
        SolderForm.HintLabel.Caption := L('请在所选原理图页只选一个能唯一匹配 PCB 的元件');
        Exit;
    End;
    If ShowPCB Then
        If SelectRef(Found,True) Then Highlight(True);
End;

Function SelectedOnSheet : String;
Var
    Sheet : ISch_Document;
    It : ISch_Iterator;
    Part : ISch_Component;
    Count : Integer;
Begin
    Result := '';
    If SchServer = Nil Then Exit;
    Sheet := SchServer.GetCurrentSchDocument;
    If Sheet = Nil Then Exit;
    Count := 0;
    It := Sheet.SchIterator_Create;
    It.AddFilter_ObjectSet(MkSet(eSchComponent));
    Try
        Part := It.FirstSchObject;
        While Part <> Nil Do
        Begin
            If Part.Selection Then
            Begin
                Inc(Count);
                Result := Part.UniqueId;
            End;
            Part := It.NextSchObject;
        End;
    Finally
        Sheet.SchIterator_Destroy(It);
    End;
    If Count <> 1 Then Result := '';
End;

Function FocusArgument(Kind, Value : String) : String;
Var
    I : Integer;
Begin
    Result := '';
    If (Value = '') Or (Length(Value) > 128) Then Exit;
    For I := 1 To Length(Value) Do
        If Pos(UpperCase(Copy(Value,I,1)),'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-.+') = 0 Then Exit;
    Result := ' --' + Kind + '=' + Value;
End;

Procedure OpenLinkedView(Path, Preferred, Selection : String);
Var
    Exe, TabFile, Args : String;
    Doc : IServerDocument;
    Code : Integer;
Begin
    Exe := L('EXE_PATH');
    TabFile := ExtractFilePath(Exe) + 'AD-Solder.3D';
    If (Not FileExists(Exe)) Or (Not FileExists(TabFile)) Then
    Begin
        ShowMessage(L('缺少焊接助手文件，请在工程目录重新运行 npm run build:windows。'));
        Exit;
    End;
    If (Path = '') Or (Not FileExists(Path)) Then
    Begin
        ShowMessage(L('未找到已保存的工程，请先保存工程并激活对应 PCB。'));
        Exit;
    End;
    { A dedicated free document provides a tab and an HWND. Do not embed in
      an editable design or fall back to a separate window. }
    Doc := Client.OpenDocument('Text', TabFile);
    If Doc = Nil Then
    Begin
        ShowMessage(L('无法打开 AD-Solder.3D 标签。'));
        Exit;
    End;
    Client.ShowDocument(Doc);
    If Client.CurrentView = Nil Then Exit;
    If UpperCase(Client.CurrentView.OwnerDocument.FileName) <> UpperCase(TabFile) Then
    Begin
        ShowMessage(L('未能激活焊接助手标签。请关闭旧标签后重新运行。'));
        Exit;
    End;
    Args := ' --ad-tab ' + IntToStr(Client.CurrentView.GetHandle) + ' "' + Path + '"';
    If Preferred <> '' Then Args := Args + ' "' + Preferred + '"';
    Code := RunApplication('"' + Exe + '"' + Args + Selection);
    If Code <> 0 Then ShowMessage(GetErrorMessage(Code));
End;

Procedure TSolderForm.LayoutClick(Sender : TObject);
Begin
    If ProjectFile <> '' Then OpenLinkedView(ProjectFile,BoardFile,'') Else OpenLinkedView(BoardFile,'','');
End;

Procedure RunWorkbench;
Var
    Pr : IProject;
    Doc : IServerDocument;
    P, Preferred, Selection, SheetFile : String;
    B : IPCB_Board;
Begin
    P := '';
    Preferred := '';
    Selection := '';
    SheetFile := '';
    If Client.CurrentView <> Nil Then
    Begin
        Doc := Client.CurrentView.OwnerDocument;
        If Doc <> Nil Then
            If UpperCase(ExtractFileExt(Doc.FileName)) = '.PCBDOC' Then
            Begin
                Preferred := Doc.FileName;
                P := Preferred;
                If PCBServer <> Nil Then
                Begin
                    B := PCBServer.GetCurrentPCBBoard;
                    If B <> Nil Then
                        If UpperCase(B.FileName) = UpperCase(Preferred) Then
                            Selection := FocusArgument('ref',SelectedOnBoard(B));
                End;
            End
            Else If UpperCase(ExtractFileExt(Doc.FileName)) = '.SCHDOC' Then
            Begin
                SheetFile := Doc.FileName;
                Selection := FocusArgument('uid',SelectedOnSheet);
            End;
    End;
    If SheetFile <> '' Then Pr := ProjectFor(SheetFile) Else Pr := ProjectFor(P);
    If Pr <> Nil Then P := Pr.DM_ProjectFullPath;
    If P = '' Then
    Begin
        ShowMessage(L('请在 AD 中激活一个 PrjPcb 工程或 PcbDoc 板卡'));
        Exit;
    End;
    OpenLinkedView(P,Preferred,Selection);
End;

Procedure TSolderForm.VariantChange(Sender : TObject);
Begin
    If Busy Or (Not Ready) Or (SolderForm.VariantBox.ItemIndex < 0) Then Exit;
    SetAssembly(SolderForm.VariantBox.ItemIndex);
    Try
        LoadProgress;
    Except
        States.Assign(DefaultsList);
        SolderForm.HintLabel.Caption := L('进度读取失败，当前显示初始状态');
    End;
    ResetFilters;
    DrawRows;
    Highlight(False);
End;
