{ Test-only procedure for the unmodified public UNO fixture. }
Var
    Report : TStringList;
    ReportPath, TestPhase : String;

Procedure TestLog(S : String);
Begin
    TestPhase := S;
    Report.Add(S);
    Report.SaveToFile(ReportPath);
End;

Procedure InitSelectionTest;
Var
    B : IPCB_Board;
Begin
    B := ProjectBoard;
    If B = Nil Then
    Begin
        ShowMessage(L('请先打开并激活 Altium PCB 文档，再运行 RunSolder'));
        Exit;
    End;
    Ready := False;

    InitLists;
    ResetFilters;
    ReadComponents(B);
    Ready := True;
End;

Procedure VerifySolder;
Var
    B : IPCB_Board;
    Pr : IProject;
    I, G, N, Good, K : Integer;
    Root, Old, Link : String;
    Ok : Boolean;
Begin
    Pr := ProjectFor('');
    If Pr = Nil Then Exit;
    If ExtractFileName(Pr.DM_ProjectFullPath) <> '28_Pin Project V1.1.PrjPcb' Then Exit;
    Root := ExtractFilePath(Pr.DM_ProjectFullPath);
    If Not FileExists(Root + '..\ad-test3\VerifyAD.PrjScr') Then Exit;
    Report := TStringList.Create;
    ReportPath := Root + '..\project-check3.log';
    TestLog('start ' + ExtractFileName(Pr.DM_ProjectFullPath));
    Try
        InitSelectionTest;
        TestLog('loaded ' + SolderForm.Summary.Caption);
        If RefList.Count <> 106 Then Exit;
        N := RefList.IndexOf('R1');
        TestLog('R1 ' + ValuesList.Strings[N] + ' / ' + Footprints.Strings[N] + ' / ' + Sources.Strings[N]);
        If ValuesList.Strings[N] <> '100K R' Then Exit;
        If States.Strings[RefList.IndexOf('FID1')] <> '2' Then Exit;
        TestLog('sheets ' + IntToStr(Sheets.Count) + ' preferred ' + ExtractFileName(PreferredSheet));
        If (Sheets.Count <> 4) Or (Pos('[03]',PreferredSheet) < 1) Then Exit;
        SolderForm.FindBox.Text := 'R1';
        TestLog('search ' + IntToStr(Members.Count) + ' rows, selection ' + SingleSelection + ' ' + SolderForm.HintLabel.Caption);
        If (Members.Count <> 1) Or (SingleSelection <> 'R1') Then Exit;
        K := FocusSheet(True);
        TestLog('matched R1=' + IntToStr(K));
        If K <> 1 Then Exit;
        If Not ShowPCB Then Exit;
        ChangeState(1);
        TestLog('marked ' + SolderForm.Summary.Caption);
        If States.Strings[N] <> '1' Then Exit;
        LoadProgress;
        If States.Strings[N] <> '1' Then Exit;
        TestLog('persisted');
        ChangeState(1);
        ChangeState(3);
        If States.Strings[N] <> '2' Then Exit;
        UndoLast;
        If States.Strings[N] <> '0' Then Exit;
        TestLog('omit and undo');
        ResetFilters;
        DrawRows;
        Ok := SelectRef('U4',True);
        If Not Ok Then Exit;
        ActivateRow(TargetRow,-1,True);
        N := ActiveRows.Count;
        TestLog('group size ' + IntToStr(N));
        If N <> 4 Then Exit;
        K := FocusSheet(True);
        If K <> 4 Then Exit;
        TestLog('matched symbols ' + IntToStr(K));
        If Not ShowPCB Then Exit;
        ChangeState(2);
        Good := 0;
        For I := 0 To States.Count-1 Do If States.Strings[I] = '1' Then Inc(Good);
        If Good <> 4 Then Exit;
        TestLog('batch ' + SolderForm.Summary.Caption);
        UndoLast;
        TestLog('restore ' + SolderForm.Summary.Caption);
        SelectRef('U2',True);
        Highlight(False);
        If SingleSelection <> 'U2' Then Exit;
        LastPicked := '';
        SyncBoard(True);
        If TargetPart < 0 Then Exit;
        If RefList.Strings[StrToInt(ActiveRows.Strings[TargetPart])] <> 'U2' Then Exit;
        TestLog('PCB to list U2');
        If VariantIds.Count <> 2 Then Exit;
        SetAssembly(1);
        LoadProgress;
        DrawRows;
        If States.Strings[RefList.IndexOf('R26')] <> '2' Then Exit;
        TestLog('variant 1 ' + SolderForm.Summary.Caption);
        SetAssembly(2);
        LoadProgress;
        DrawRows;
        If Pos('10.000MHZ',ValuesList.Strings[RefList.IndexOf('Y1')]) = 0 Then Exit;
        TestLog('variant 2 ' + SolderForm.Summary.Caption);
        SetAssembly(0);
        LoadProgress;
        DrawRows;
        SelectRef('U2',True);
        Highlight(False);
        ViewMode(2);
        ViewMode(7);
        TestLog('PASS');
    Except
        TestLog('FAILED after ' + TestPhase);
    End;
    If Ready Then ReleaseLists;
    Ready := False;
    Report.Free;
End;
