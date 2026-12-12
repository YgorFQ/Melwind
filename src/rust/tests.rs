use super::catalog::Id;
use super::*;

/// Build isolated catalog fixtures without opening the user's profile.
fn sample() -> Result<Catalog> {
    let dir = std::env::current_dir()?.join(format!(
        "work/rust-{}-{}",
        std::process::id(),
        fastrand::u64(..)
    ));
    let mut c = Catalog::open(&dir)?;
    c.db.execute_batch(r#"
      INSERT INTO tracks(reference,file_name,modified,size,embedded,technical,status,added) VALUES
      ('relative:a.wav','a.wav',0,1,'{"artist":"Água","title":"Café","album":"Sol","track":"2/2"}','{"duration":72.1}','ready',0),
      ('relative:b.wav','b.wav',0,1,'{"artist":"Água","title":"Dia","album":"Sol","track":"1/2"}','{}','ready',1),
      ('relative:c.wav','c.wav',0,1,'{"artist":"Luz","title":"Noite"}','{}','missing',2);
      INSERT INTO playlists(name,added) VALUES('Viagem',1);"#)?;
    c.reload()?;
    Ok(c)
}

/// Confirm that the editor stores local changes and playlist order together.
#[test]
fn metadata_membership_and_favorites_survive_reopening() -> Result<()> {
    let mut c = sample()?;
    let fields = [("title", "Título")];
    for id in [2, 1, 2] {
        c.save_details(id, &["Minha edição".into()], &fields, &HashSet::from([1]))?;
    }
    c.db.execute("UPDATE tracks SET favorite=1 WHERE id=1", [])?;
    c.set("volume", json!(0.25))?;
    let root = c.root.clone();
    drop(c);
    let mut c = Catalog::open(&root)?;
    assert_eq!(c.lists[0].members, vec![2, 1]);
    assert_eq!(c.tracks[&1].title, "Minha edição");
    assert_eq!(c.details(1)?.0["title"], "Café");
    assert!(c.tracks[&1].favorite);
    assert_eq!(c.pref("volume"), 0.25);
    c.save_details(1, &[String::new()], &fields, &HashSet::new())?;
    assert_eq!(c.lists[0].members, vec![2]);
    assert_eq!(c.tracks[&1].title, "Café");
    Ok(())
}

/// Prevent traversal when resolving a portable reference.
#[test]
fn path_resolution_rejects_parent_directory() -> Result<()> {
    let c = sample()?;
    assert_eq!(c.path(1)?, c.root.join("a.wav"));
    c.db.execute(
        "UPDATE tracks SET reference='relative:../other.wav' WHERE id=1",
        [],
    )?;
    assert!(c.path(1).is_err());
    Ok(())
}

/// Verify that browsing and shuffle preserve history and exclude missing entries.
#[test]
fn browse_and_search_keep_queue_and_history() -> Result<()> {
    let ctx = Context::default();
    let mut app = Player::new(sample()?, &ctx, false);
    app.original = vec![1, 2, 3];
    app.order = app.original.clone();
    app.current = Some(2);
    app.shuffle = true;
    app.randomize();
    assert_eq!(app.order, vec![1, 2, 3]);
    app.navigate(Page::Albums);
    assert_eq!(app.groups.len(), 2);
    app.navigate(Page::Group(true, "Sol".into(), "Água".into()));
    assert_eq!(app.rows, vec![2, 1]);
    app.search = "AGUA cafe".into();
    app.filter();
    assert_eq!(app.rows, vec![1]);
    app.favorite(1)?;
    app.navigate(Page::Favorites);
    app.favorite(1)?;
    assert!(app.rows.is_empty());
    app.refresh()?;
    assert_eq!(app.order, vec![1, 2]);
    assert_eq!(app.current, Some(2));
    Ok(())
}

/// Exercise virtualized screens and dialogs with both supported layouts.
#[test]
fn every_screen_handles_large_lists_and_small_windows() -> Result<()> {
    let mut db = sample()?;
    db.db.execute_batch("WITH RECURSIVE seq(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM seq WHERE i<1000)
        INSERT INTO tracks(reference,file_name,modified,size,embedded,technical,status,added)
        SELECT 'relative:'||i||'.wav','file.wav',0,1,json_object('title',i||' title','album',i||' album'),'{}','ready',0 FROM seq")?;
    db.reload()?;
    let ctx = Context::default();
    let mut app = Player::new(db, &ctx, false);
    app.order = (1..1004).collect::<Vec<Id>>();
    for (width, height) in [(810., 570.), (1260., 800.)] {
        for page in [
            Page::Library,
            Page::Albums,
            Page::Artists,
            Page::Playlist(1),
            Page::Favorites,
        ] {
            app.navigate(page);
            for pass in 0..3 {
                if pass == 1 {
                    app.details(1)?;
                }
                if pass == 2 {
                    app.dialog = Some(Dialog::Settings);
                }
                let input = RawInput {
                    screen_rect: Some(Rect::from_min_size(Pos2::ZERO, vec2(width, height))),
                    ..Default::default()
                };
                let out = ctx.run(input, |ctx| app.update(ctx));
                assert!(app.error.is_empty(), "{}", app.error);
                assert!(!out.shapes.is_empty());
                assert!(out.shapes.len() < 1600);
                app.dialog = None;
            }
        }
    }
    Ok(())
}
