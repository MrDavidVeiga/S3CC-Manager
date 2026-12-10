use crate::{
    dbpf::Package,
    resource_cfg::{find_resource_cfg, package_priority, parse_resource_cfg, ResourceCfgInfo},
    structure_manager::{append_log, ManualOperationRecord},
    workspace::{active_profile, ensure_writable, is_protected, load_workspace_for_root, OrganizationProfile},
};
use serde::Serialize;
use std::{fs, path::{Path, PathBuf}};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all="camelCase")]
pub struct CoverageEntry {
    pub path:String,
    pub relative_path:String,
    pub covered:bool,
    pub priority:Option<i32>,
    pub rule:Option<String>,
    pub depth:usize,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all="camelCase")]
pub struct HealthStats {
    pub packages:usize,
    pub readable:usize,
    pub unreadable:usize,
    pub empty_folders:usize,
    pub resource_cfg_uncovered:usize,
    pub packages_outside_root:usize,
    pub content_patch:usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all="camelCase")]
pub struct EmptyFolderEntry {
    pub relative_path:String,
    pub protected:bool,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all="camelCase")]
pub struct PackagePathGroup {
    pub folder:String,
    pub package_count:usize,
    pub examples:Vec<String>,
}
#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all="camelCase")]
pub struct EmptyFolderRemovalResult {
    pub removed:usize,
    pub removed_paths:Vec<String>,
    pub skipped_protected:usize,
    pub skipped_not_empty:usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all="camelCase")]
pub struct ModsHealthReport {
    pub root:String,
    pub stats:HealthStats,
    pub empty_folders:Vec<EmptyFolderEntry>,
    pub unreadable_groups:Vec<PackagePathGroup>,
    pub outside_groups:Vec<PackagePathGroup>,
    pub coverage:Vec<CoverageEntry>,
    pub uncovered_groups:Vec<UncoveredGroup>,
    pub content_patch:Vec<crate::content_patch::ContentPatchEntry>,
    pub resource_cfg:Option<ResourceCfgInfo>,
}

fn canonical_root(folder:&str)->Result<PathBuf,String>{
    let root=PathBuf::from(folder.trim()).canonicalize().map_err(|e|format!("Could not resolve root: {e}"))?;
    if !root.is_dir(){return Err("Selected root is not a directory.".into());}
    Ok(root)
}
fn is_package(path:&Path)->bool{
    path.extension().and_then(|v|v.to_str()).map(|v|v.eq_ignore_ascii_case("package")).unwrap_or(false)
}
fn rel(root:&Path,path:&Path)->String{
    path.strip_prefix(root).unwrap_or(path).to_string_lossy().replace('/',"\\")
}
fn protected_empty_tree(root:&Path,path:&Path,profile:&OrganizationProfile)->bool{
    if is_protected(&rel(root,path),profile){return true;}
    walkdir::WalkDir::new(path).follow_links(false).min_depth(1).into_iter().filter_map(Result::ok)
        .filter(|e|e.file_type().is_dir())
        .any(|e|is_protected(&rel(root,e.path()),profile))
}
fn empty_dirs(root:&Path,profile:&OrganizationProfile)->Vec<EmptyFolderEntry>{
    // List only the topmost root of each recursively empty tree.
    let mut empty=std::collections::HashSet::<PathBuf>::new();
    for e in walkdir::WalkDir::new(root).follow_links(false).min_depth(1).into_iter().filter_map(Result::ok){
        if e.file_type().is_dir() && crate::executor::dir_is_recursively_empty(e.path()){
            empty.insert(e.path().to_path_buf());
        }
    }
    let mut out=empty.iter()
        .filter(|path|path.parent().map(|parent|!empty.contains(parent)).unwrap_or(true))
        .map(|path|EmptyFolderEntry{
            relative_path:rel(root,path),
            protected:protected_empty_tree(root,path,profile),
        })
        .collect::<Vec<_>>();
    out.sort_by_key(|v|v.relative_path.to_ascii_lowercase());
    out
}
fn display_path(path:&Path)->String{
    let text=path.to_string_lossy().replace('/',"\\");
    text.strip_prefix("\\\\?\\").unwrap_or(&text).to_string()
}
fn group_package_paths<'a>(paths:impl IntoIterator<Item=&'a str>)->Vec<PackagePathGroup>{
    let mut grouped=std::collections::BTreeMap::<String,PackagePathGroup>::new();
    for path in paths{
        let normalized=path.replace('/',"\\");
        let folder=normalized.split('\\').next().unwrap_or("").to_string();
        let group=grouped.entry(folder.clone()).or_insert_with(||PackagePathGroup{folder,..Default::default()});
        group.package_count+=1;
        if group.examples.len()<5{group.examples.push(normalized);}
    }
    let mut out=grouped.into_values().collect::<Vec<_>>();
    for group in &mut out{group.examples.sort_by_key(|v|v.to_ascii_lowercase());}
    out.sort_by(|a,b|b.package_count.cmp(&a.package_count).then_with(||a.folder.to_ascii_lowercase().cmp(&b.folder.to_ascii_lowercase())));
    out
}
fn outside_package_groups(root:&Path)->Vec<PackagePathGroup>{
    let Some(parent)=root.parent() else{return Vec::new();};
    let mut grouped=std::collections::BTreeMap::<String,PackagePathGroup>::new();
    for e in walkdir::WalkDir::new(parent).follow_links(false).max_depth(6).into_iter().filter_map(Result::ok){
        if !e.file_type().is_file() || !is_package(e.path()) || e.path().starts_with(root){continue;}
        if crate::app_data::is_data_path(e.path()){continue;}
        let Ok(relative)=e.path().strip_prefix(parent) else{continue;};
        let Some(first)=relative.components().next() else{continue;};
        // Files directly beside the selected root group under the parent;
        // everything else groups under its sibling top-level folder. Only
        // counts and five examples leave the backend, never thousands of paths.
        let folder_path=if relative.components().count()==1{parent.to_path_buf()}else{parent.join(first.as_os_str())};
        let folder=display_path(&folder_path);
        let group=grouped.entry(folder.clone()).or_insert_with(||PackagePathGroup{folder,..Default::default()});
        group.package_count+=1;
        if group.examples.len()<5{group.examples.push(display_path(e.path()));}
    }
    let mut out=grouped.into_values().collect::<Vec<_>>();
    for group in &mut out{group.examples.sort_by_key(|v|v.to_ascii_lowercase());}
    out.sort_by(|a,b|b.package_count.cmp(&a.package_count).then_with(||a.folder.to_ascii_lowercase().cmp(&b.folder.to_ascii_lowercase())));
    out
}
enum EmptyRemoval { Removed, Protected, NotEmpty }
fn remove_empty_folder_at(root:&Path,relative_path:&str,profile:&OrganizationProfile)->Result<EmptyRemoval,String>{
    let normalized=relative_path.replace('\\',"/");
    let relative=Path::new(&normalized);
    if relative.as_os_str().is_empty() || relative.is_absolute() || relative.components().any(|c|matches!(c,std::path::Component::ParentDir|std::path::Component::RootDir|std::path::Component::Prefix(_))){
        return Err("Unsafe empty-folder path.".into());
    }
    let candidate=root.join(relative);
    let meta=fs::symlink_metadata(&candidate).map_err(|e|format!("Could not inspect folder: {e}"))?;
    if meta.file_type().is_symlink() || !meta.is_dir(){return Err("Target is not a regular directory.".into());}
    let canonical=candidate.canonicalize().map_err(|e|e.to_string())?;
    if !canonical.starts_with(root)||canonical==root{return Err("Target is outside the selected root.".into());}
    if protected_empty_tree(root,&canonical,profile){return Ok(EmptyRemoval::Protected);}
    if !crate::executor::dir_is_recursively_empty(&canonical){return Ok(EmptyRemoval::NotEmpty);}
    if !crate::executor::remove_recursively_empty(&canonical){return Err("Could not remove empty folder.".into());}
    let _ = append_log(
        root,
        &ManualOperationRecord {
            created_at: chrono::Local::now().to_rfc3339(),
            operation: "remove_empty_folder".to_string(),
            source_relative_path: Some(relative_path.to_string()),
            destination_relative_path: None,
            sha256: None,
            size: None,
            backup_path: None,
        },
    );
    Ok(EmptyRemoval::Removed)
}
#[tauri::command]
pub fn remove_empty_folder(folder:String,relative_path:String)->Result<bool,String>{
    let root=canonical_root(&folder)?;
    ensure_writable(&root)?;
    let profile=active_profile(&load_workspace_for_root(&root));
    match remove_empty_folder_at(&root,&relative_path,&profile)?{
        EmptyRemoval::Removed=>Ok(true),
        EmptyRemoval::Protected=>Err("Folder is protected and was not removed.".into()),
        EmptyRemoval::NotEmpty=>Err("Folder is not empty.".into()),
    }
}
#[tauri::command]
pub fn remove_empty_folders(folder:String,relative_paths:Vec<String>)->Result<EmptyFolderRemovalResult,String>{
    let root=canonical_root(&folder)?;
    ensure_writable(&root)?;
    let profile=active_profile(&load_workspace_for_root(&root));
    let mut result=EmptyFolderRemovalResult::default();
    for relative_path in relative_paths{
        match remove_empty_folder_at(&root,&relative_path,&profile)?{
            EmptyRemoval::Removed=>{result.removed+=1;result.removed_paths.push(relative_path);}
            EmptyRemoval::Protected=>result.skipped_protected+=1,
            EmptyRemoval::NotEmpty=>result.skipped_not_empty+=1,
        }
    }
    Ok(result)
}


#[derive(Debug, Clone, Serialize)]
#[serde(rename_all="camelCase")]
pub struct UncoveredGroup {
    pub folder:String,
    pub package_count:usize,
    pub max_depth:usize,
    pub examples:Vec<String>,
    pub cfg_priority:i32,
    pub cfg_lines:Vec<String>,
    pub cfg_fix_available:bool,
    pub cfg_unavailable_reason:Option<String>,
    pub move_available:bool,
    pub move_unavailable_reason:Option<String>,
    pub move_destination:Option<String>,
    pub move_collision_count:usize,
    pub move_collision_examples:Vec<String>,
}
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all="camelCase")]
pub struct ResourceCfgFixResult {
    pub cfg_path:String,
    pub backup_path:String,
    pub lines:Vec<String>,
}
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all="camelCase")]
pub struct MoveUncoveredResult {
    pub source_relative_path:String,
    pub destination_relative_path:String,
    pub package_count:usize,
}
const MAX_CFG_PATTERN_DEPTH:usize=12;
fn cfg_priority_for(folder:&str)->i32{
    if folder.eq_ignore_ascii_case("Overrides"){1000}else{500}
}
fn cfg_pattern(folder:&str,depth:usize)->String{
    if folder.is_empty(){return "*.package".to_string();}
    let mut pattern=folder.replace('\\',"/");
    for _ in 1..depth{pattern.push_str("/*");}
    pattern.push_str("/*.package");
    pattern
}
fn cfg_lines_for(folder:&str,depths:&std::collections::BTreeSet<usize>,cfg:&ResourceCfgInfo)->Vec<String>{
    let existing=cfg.rules.iter().map(|r|r.pattern.replace('\\',"/").to_ascii_lowercase()).collect::<std::collections::HashSet<_>>();
    let patterns=depths.iter().map(|d|cfg_pattern(folder,*d))
        .filter(|p|!existing.contains(&p.to_ascii_lowercase())).collect::<Vec<_>>();
    if patterns.is_empty(){return Vec::new();}
    let mut lines=vec![format!("Priority {}",cfg_priority_for(folder))];
    lines.extend(patterns.into_iter().map(|p|format!("PackedFile {p}")));
    lines
}
fn move_collisions(source:&Path,destination:&Path)->(usize,Vec<String>){
    if !destination.exists(){return (0,Vec::new());}
    let dest_meta=match fs::symlink_metadata(destination){Ok(m)=>m,Err(_)=>return (1,vec![destination.to_string_lossy().to_string()])};
    if dest_meta.file_type().is_symlink() || !dest_meta.is_dir(){
        return (1,vec![destination.to_string_lossy().to_string()]);
    }
    let mut count=0;let mut examples=Vec::new();
    for e in walkdir::WalkDir::new(source).follow_links(false).min_depth(1).into_iter().filter_map(Result::ok){
        let Ok(relative)=e.path().strip_prefix(source) else{continue;};
        let target=destination.join(relative);
        if !target.exists() && fs::symlink_metadata(&target).is_err(){continue;}
        let both_dirs=e.file_type().is_dir() && fs::symlink_metadata(&target).map(|m|m.is_dir() && !m.file_type().is_symlink()).unwrap_or(false);
        if !both_dirs{
            count+=1;
            if examples.len()<5{examples.push(relative.to_string_lossy().replace('/',"\\"));}
        }
    }
    (count,examples)
}
fn uncovered_groups(root:&Path,cfg_dir:Option<&Path>,cfg:Option<&ResourceCfgInfo>,coverage:&[CoverageEntry],profile:&OrganizationProfile)->Vec<UncoveredGroup>{
    let Some(cfg_dir)=cfg_dir else{return Vec::new();};
    let mut grouped=std::collections::BTreeMap::<String,(usize,std::collections::BTreeSet<usize>,Vec<String>)>::new();
    for entry in coverage.iter().filter(|e|!e.covered){
        let path=Path::new(&entry.path);
        let Ok(relative)=path.strip_prefix(cfg_dir) else{continue;};
        let components=relative.components().collect::<Vec<_>>();
        if components.is_empty(){continue;}
        let (folder,depth)=if components.len()==1{
            (String::new(),0)
        }else{
            (components[0].as_os_str().to_string_lossy().to_string(),components.len()-1)
        };
        let item=grouped.entry(folder).or_default();
        item.0+=1;item.1.insert(depth);
        if item.2.len()<5{item.2.push(rel(cfg_dir,path));}
    }
    grouped.into_iter().map(|(folder,(count,depths,examples))|{
        let max_depth=*depths.iter().max().unwrap_or(&0);
        let (cfg_lines,cfg_fix_available,cfg_unavailable_reason)=match cfg{
            None=>(Vec::new(),false,Some("missing_cfg".to_string())),
            Some(cfg) if !cfg.precedence_reliable=>(Vec::new(),false,Some("advanced_cfg".to_string())),
            Some(_) if max_depth>MAX_CFG_PATTERN_DEPTH=>(Vec::new(),false,Some("too_deep".to_string())),
            Some(cfg)=>{
                let lines=cfg_lines_for(&folder,&depths,cfg);
                if lines.is_empty(){(lines,false,Some("no_new_patterns".to_string()))}
                else{(lines,true,None)}
            }
        };
        let standard=folder.eq_ignore_ascii_case("Packages")||folder.eq_ignore_ascii_case("Overrides");
        let source=cfg_dir.join(&folder);
        let destination=root.join("Packages").join(&folder);
        let (collision_count,collision_examples)=if folder.is_empty()||standard{(0,Vec::new())}else{move_collisions(&source,&destination)};
        let protected=!folder.is_empty() && protected_empty_tree(root,&source,profile);
        let (move_available,move_unavailable_reason,move_destination)=if folder.is_empty(){
            (false,Some("root_files".to_string()),None)
        }else if standard{
            (false,Some("standard_folder".to_string()),None)
        }else if source.parent()!=Some(root){
            (false,Some("outside_root".to_string()),None)
        }else if protected{
            (false,Some("protected".to_string()),Some(rel(root,&destination)))
        }else if collision_count>0{
            (false,Some("collisions".to_string()),Some(rel(root,&destination)))
        }else{
            (true,None,Some(rel(root,&destination)))
        };
        UncoveredGroup{
            folder:folder.clone(),package_count:count,max_depth,examples,
            cfg_priority:cfg_priority_for(&folder),cfg_lines,cfg_fix_available,cfg_unavailable_reason,
            move_available,move_unavailable_reason,move_destination,
            move_collision_count:collision_count,move_collision_examples:collision_examples,
        }
    }).collect()
}
fn validate_top_folder(folder:&str,allow_standard:bool)->Result<String,String>{
    let folder=folder.trim();
    if folder.is_empty(){return Ok(String::new());}
    if folder.contains(['\\','/','\0']) || folder=="." || folder==".."{
        return Err("Folder must be a single top-level folder name.".into());
    }
    if !allow_standard && (folder.eq_ignore_ascii_case("Packages")||folder.eq_ignore_ascii_case("Overrides")){
        return Err("Packages and Overrides cannot be moved.".into());
    }
    Ok(folder.to_string())
}
fn uncovered_depths(root:&Path,cfg_dir:&Path,cfg:&ResourceCfgInfo,folder:&str)->std::collections::BTreeSet<usize>{
    let mut depths=std::collections::BTreeSet::new();
    for e in walkdir::WalkDir::new(root).follow_links(false).into_iter().filter_map(Result::ok){
        if !e.file_type().is_file() || !is_package(e.path()){continue;}
        if crate::resource_cfg::package_priority(cfg,cfg_dir,e.path()).is_some(){continue;}
        let Ok(relative)=e.path().strip_prefix(cfg_dir) else{continue;};
        let components=relative.components().collect::<Vec<_>>();
        if components.len()==1{
            if folder.is_empty(){depths.insert(0);}
        }else if components[0].as_os_str().to_string_lossy().eq_ignore_ascii_case(folder){
            depths.insert(components.len()-1);
        }
    }
    depths
}
fn append_cfg_lines(cfg_path:&Path,lines:&[String])->Result<String,String>{
    let original=fs::read(cfg_path).map_err(|e|format!("Could not read Resource.cfg: {e}"))?;
    let newline=if original.windows(2).any(|w|w==b"\r\n"){"\r\n"}else{"\n"};
    let mut updated=original.clone();
    if !updated.is_empty() && !updated.ends_with(b"\n"){updated.extend_from_slice(newline.as_bytes());}
    if !updated.is_empty(){updated.extend_from_slice(newline.as_bytes());}
    for line in lines{
        updated.extend_from_slice(line.as_bytes());
        updated.extend_from_slice(newline.as_bytes());
    }
    let stamp=chrono::Local::now().format("%Y%m%d-%H%M%S").to_string();
    let mut backup=None;
    for suffix in 0..10_000usize{
        let name=if suffix==0{format!("Resource.cfg.bak-{stamp}")}else{format!("Resource.cfg.bak-{stamp}-{suffix}")};
        let candidate=cfg_path.with_file_name(name);
        if !candidate.exists(){backup=Some(candidate);break;}
    }
    let backup=backup.ok_or("Could not allocate a Resource.cfg backup filename.")?;
    fs::write(&backup,&original).map_err(|e|format!("Could not create Resource.cfg backup: {e}"))?;
    let temp=cfg_path.with_file_name(format!(".Resource.cfg.tmp-{}-{}",std::process::id(),chrono::Local::now().timestamp_nanos_opt().unwrap_or_default()));
    let write_result=(||->Result<(),String>{
        fs::write(&temp,&updated).map_err(|e|format!("Could not write updated Resource.cfg: {e}"))?;
        #[cfg(windows)]
        {
            if cfg_path.exists(){fs::remove_file(cfg_path).map_err(|e|format!("Could not replace Resource.cfg: {e}"))?;}
        }
        fs::rename(&temp,cfg_path).map_err(|e|format!("Could not replace Resource.cfg: {e}"))
    })();
    if let Err(error)=write_result{
        let _=fs::remove_file(&temp);
        if !cfg_path.exists(){let _=fs::copy(&backup,cfg_path);}
        return Err(error);
    }
    Ok(backup.to_string_lossy().to_string())
}
#[tauri::command]
pub fn add_resource_cfg_folder(folder:String,top_folder:String)->Result<ResourceCfgFixResult,String>{
    let root=canonical_root(&folder)?;
    ensure_writable(&root)?;
    let top_folder=validate_top_folder(&top_folder,true)?;
    let cfg_path=find_resource_cfg(&root).ok_or("No Resource.cfg was found at the selected root or its parent.")?;
    let cfg_dir=cfg_path.parent().ok_or("Resource.cfg has no parent folder.")?.to_path_buf();
    if cfg_dir!=root && Some(cfg_dir.as_path())!=root.parent(){
        return Err("Resource.cfg is outside the selected root and its parent.".into());
    }
    if !top_folder.is_empty(){
        let source=cfg_dir.join(&top_folder);
        let meta=fs::symlink_metadata(&source).map_err(|e|format!("Could not inspect folder: {e}"))?;
        if meta.file_type().is_symlink() || !meta.is_dir(){return Err("Target is not a regular top-level directory.".into());}
    }
    let cfg=parse_resource_cfg(&cfg_path)?;
    if !cfg.precedence_reliable{
        return Err("Resource.cfg uses advanced Scan/Select/End/StopScan directives, so appending is unsafe.".into());
    }
    let depths=uncovered_depths(&root,&cfg_dir,&cfg,&top_folder);
    if depths.is_empty(){return Err("No uncovered packages remain in that folder.".into());}
    if depths.iter().max().copied().unwrap_or(0)>MAX_CFG_PATTERN_DEPTH{
        return Err(format!("Packages are nested deeper than the supported {MAX_CFG_PATTERN_DEPTH} folder levels."));
    }
    let lines=cfg_lines_for(&top_folder,&depths,&cfg);
    if lines.is_empty(){return Err("Resource.cfg already contains those patterns.".into());}
    let backup_path=append_cfg_lines(&cfg_path,&lines)?;
    let _=append_log(&root,&ManualOperationRecord{
        created_at:chrono::Local::now().to_rfc3339(),
        operation:"add_resource_cfg_folder".to_string(),
        source_relative_path:Some(if top_folder.is_empty(){".".to_string()}else{top_folder}),
        destination_relative_path:Some("Resource.cfg".to_string()),
        sha256:None,size:None,
            backup_path: None,
    });
    Ok(ResourceCfgFixResult{cfg_path:cfg_path.to_string_lossy().to_string(),backup_path,lines})
}
fn merge_move(source:&Path,destination:&Path,moved:&mut Vec<(PathBuf,PathBuf)>,created:&mut Vec<PathBuf>)->Result<(),String>{
    if !destination.exists(){
        fs::create_dir(destination).map_err(|e|format!("Could not create {}: {e}",destination.display()))?;
        created.push(destination.to_path_buf());
    }
    for entry in fs::read_dir(source).map_err(|e|format!("Could not read {}: {e}",source.display()))?{
        let entry=entry.map_err(|e|e.to_string())?;
        let file_type=entry.file_type().map_err(|e|e.to_string())?;
        if file_type.is_symlink(){return Err(format!("Refusing to move symbolic link {}",entry.path().display()));}
        let target=destination.join(entry.file_name());
        if file_type.is_dir(){
            merge_move(&entry.path(),&target,moved,created)?;
            let _=fs::remove_dir(entry.path());
        }else{
            if target.exists(){return Err(format!("Destination already exists: {}",target.display()));}
            fs::rename(entry.path(),&target).map_err(|e|format!("Could not move {}: {e}",entry.path().display()))?;
            moved.push((entry.path(),target));
        }
    }
    Ok(())
}
#[tauri::command]
pub fn move_uncovered_folder(folder:String,top_folder:String)->Result<MoveUncoveredResult,String>{
    let root=canonical_root(&folder)?;
    ensure_writable(&root)?;
    let top_folder=validate_top_folder(&top_folder,false)?;
    if top_folder.is_empty(){return Err("The selected root cannot be moved.".into());}
    let source=root.join(&top_folder);
    let meta=fs::symlink_metadata(&source).map_err(|e|format!("Could not inspect folder: {e}"))?;
    if meta.file_type().is_symlink() || !meta.is_dir(){return Err("Target is not a regular top-level directory.".into());}
    let canonical=source.canonicalize().map_err(|e|e.to_string())?;
    if canonical.parent()!=Some(root.as_path()){return Err("Folder is not a direct child of the selected root.".into());}
    let profile=active_profile(&load_workspace_for_root(&root));
    if protected_empty_tree(&root,&canonical,&profile){return Err("Folder is protected and was not moved.".into());}
    let packages=root.join("Packages");
    if packages.exists(){
        let meta=fs::symlink_metadata(&packages).map_err(|e|e.to_string())?;
        if meta.file_type().is_symlink() || !meta.is_dir(){return Err("Packages is not a regular directory.".into());}
    }
    let destination=packages.join(&top_folder);
    let (collisions,examples)=move_collisions(&canonical,&destination);
    if collisions>0{
        return Err(format!("Move blocked by {collisions} collision(s), for example {}.",examples.first().cloned().unwrap_or_default()));
    }
    let package_count=walkdir::WalkDir::new(&canonical).follow_links(false).into_iter().filter_map(Result::ok)
        .filter(|e|e.file_type().is_file() && is_package(e.path())).count();
    let merged=destination.exists();
    if !merged{
        fs::create_dir_all(&packages).map_err(|e|format!("Could not create Packages: {e}"))?;
        fs::rename(&canonical,&destination).map_err(|e|format!("Could not move folder: {e}"))?;
    }else{
        let mut moved=Vec::new();let mut created=Vec::new();
        if let Err(error)=merge_move(&canonical,&destination,&mut moved,&mut created){
            for (from,to) in moved.iter().rev(){
                if let Some(parent)=from.parent(){let _=fs::create_dir_all(parent);}
                let _=fs::rename(to,from);
            }
            for dir in created.iter().rev(){let _=fs::remove_dir(dir);}
            return Err(error);
        }
        let _=fs::remove_dir(&canonical);
    }
    let destination_relative=rel(&root,&destination);
    let _=append_log(&root,&ManualOperationRecord{
        created_at:chrono::Local::now().to_rfc3339(),
        operation:if merged{"move_uncovered_folder".to_string()}else{"move".to_string()},
        source_relative_path:Some(top_folder.clone()),
        destination_relative_path:Some(destination_relative.clone()),
        sha256:None,size:None,
            backup_path: None,
    });
    Ok(MoveUncoveredResult{source_relative_path:top_folder,destination_relative_path:destination_relative,package_count})
}

#[tauri::command]
pub async fn analyze_mods_health(folder:String)->Result<ModsHealthReport,String>{
    // Walking/opening packages must not block the main thread (it froze the
    // window and the Cancel button with the scan popup at 100%).
    tauri::async_runtime::spawn_blocking(move || analyze_mods_health_blocking(folder))
        .await
        .map_err(|error| format!("Health worker failed: {error}"))?
}

fn analyze_mods_health_blocking(folder:String)->Result<ModsHealthReport,String>{
    let root=canonical_root(&folder)?;
    let cfg_path=find_resource_cfg(&root);
    let resource_cfg=cfg_path.as_ref().map(|p|parse_resource_cfg(p)).transpose()?;
    let cfg_dir=cfg_path.as_ref().and_then(|p|p.parent()).map(PathBuf::from);

    let mut coverage=Vec::new();
    let mut unreadable=Vec::new();
    let mut stats=HealthStats::default();

    // The latest scan already knows which packages are readable; only files it
    // did not see (added after the scan) are opened here.
    let scanned=crate::scanner::cached_scan_readability(&root);
    for e in walkdir::WalkDir::new(&root).follow_links(false).into_iter().filter_map(Result::ok){
        if !e.file_type().is_file() || !is_package(e.path()){continue;}
        // ContentPatch.package is surfaced separately below; it is not CC,
        // so it stays out of coverage/load-order/uncovered accounting.
        if crate::content_patch::is_content_patch_package(e.path()){continue;}
        stats.packages+=1;
        let key=crate::scanner::relative_key(&rel(&root,e.path()));
        let readable=match scanned.as_ref().and_then(|map|map.get(&key).copied()){
            Some(value)=>value,
            None=>Package::load(e.path()).is_ok(),
        };
        if readable{stats.readable+=1;}else{stats.unreadable+=1;unreadable.push(rel(&root,e.path()));}
        let priority=match (&resource_cfg,&cfg_dir){
            (Some(cfg),Some(dir))=>package_priority(cfg,dir,e.path()),
            _=>None
        };
        let covered=resource_cfg.is_none() || priority.is_some();
        if !covered{stats.resource_cfg_uncovered+=1;}
        let relative=rel(&root,e.path());
        coverage.push(CoverageEntry{
            path:e.path().to_string_lossy().to_string(),
            depth:Path::new(&relative).components().count().saturating_sub(1),
            relative_path:relative,
            covered,
            priority:priority.as_ref().map(|p|p.priority),
            rule:priority.map(|p|p.rule),
        });
    }
    coverage.sort_by_key(|e|e.relative_path.to_ascii_lowercase());
    let profile=active_profile(&load_workspace_for_root(&root));
    let empty=empty_dirs(&root,&profile);stats.empty_folders=empty.len();
    let groups=uncovered_groups(&root,cfg_dir.as_deref(),resource_cfg.as_ref(),&coverage,&profile);
    let outside_groups=outside_package_groups(&root);
    stats.packages_outside_root=outside_groups.iter().map(|g|g.package_count).sum();
    let unreadable_groups=group_package_paths(unreadable.iter().map(String::as_str));
    let content_patch=crate::content_patch::content_patch_entries(&root);
    stats.content_patch=content_patch.len();
    Ok(ModsHealthReport{
        root:display_path(&root),stats,empty_folders:empty,
        unreadable_groups,outside_groups,coverage,uncovered_groups:groups,content_patch,resource_cfg
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_root(label:&str)->PathBuf{
        let root=std::env::temp_dir().join(format!("s3cc-health-{label}-{}-{}",std::process::id(),std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        let _=fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        root.canonicalize().unwrap()
    }

    #[test]
    fn lists_only_topmost_empty_tree_and_marks_protected(){
        let root=test_root("topmost");
        fs::create_dir_all(root.join("Tree").join("Child").join("Leaf")).unwrap();
        fs::create_dir_all(root.join("Packages").join("NRaas").join("Empty")).unwrap();
        fs::create_dir_all(root.join("Real").join("Child")).unwrap();
        fs::write(root.join("Real").join("Child").join("keep.txt"),b"x").unwrap();
        let mut profile=OrganizationProfile::default();
        profile.protected_folders=vec!["NRaas".to_string()];
        let empty=empty_dirs(&root,&profile);
        let paths=empty.iter().map(|e|(e.relative_path.clone(),e.protected)).collect::<Vec<_>>();
        assert!(paths.contains(&("Tree".to_string(),false)),"{paths:?}");
        assert!(!paths.iter().any(|(p,_)|p.starts_with("Tree\\")),"{paths:?}");
        assert!(paths.contains(&("Packages".to_string(),true)),"{paths:?}");
        assert!(!paths.iter().any(|(p,_)|p=="Real"),"{paths:?}");
        // Protected removal is refused even for the ancestor tree root.
        assert!(matches!(remove_empty_folder_at(&root,"Packages",&profile).unwrap(),EmptyRemoval::Protected));
        assert!(root.join("Packages").join("NRaas").exists());
        assert!(matches!(remove_empty_folder_at(&root,"Tree",&profile).unwrap(),EmptyRemoval::Removed));
        assert!(!root.join("Tree").exists());
        assert!(matches!(remove_empty_folder_at(&root,"Real",&profile).unwrap(),EmptyRemoval::NotEmpty));
        assert!(remove_empty_folder_at(&root,"..\\outside",&profile).is_err());
        let _=fs::remove_dir_all(&root);
    }

    #[test]
    fn package_path_groups_cap_examples_and_strip_verbatim_prefix(){
        let paths=(0..4694).map(|i|format!("Backup\\Folder\\p{i}.package")).collect::<Vec<_>>();
        let groups=group_package_paths(paths.iter().map(String::as_str));
        assert_eq!(groups.len(),1);
        assert_eq!(groups[0].folder,"Backup");
        assert_eq!(groups[0].package_count,4694);
        assert_eq!(groups[0].examples.len(),5);
        assert_eq!(display_path(Path::new(r"\\?\C:\Users\David\Mods")),r"C:\Users\David\Mods");
    }

    #[test]
    fn cfg_patterns_by_depth_skip_duplicates_and_use_standard_priority(){
        let cfg=ResourceCfgInfo{path:"Resource.cfg".into(),rules:vec![
            crate::resource_cfg::ResourceCfgRule{priority:500,pattern:"Custom/*.package".into(),source_line:2},
        ],warnings:vec![],precedence_reliable:true};
        let depths=[1,2,4].into_iter().collect();
        assert_eq!(cfg_lines_for("Custom",&depths,&cfg),vec![
            "Priority 500","PackedFile Custom/*/*.package","PackedFile Custom/*/*/*/*.package"]);
        assert_eq!(cfg_lines_for("Overrides",&[3].into_iter().collect(),&cfg)[0],"Priority 1000");
        assert_eq!(cfg_pattern("",0),"*.package");
    }

    #[test]
    fn cfg_append_preserves_comments_crlf_and_creates_backup(){
        let root=test_root("cfg-append");
        let cfg=root.join("Resource.cfg");
        let original="# keep me\r\nPriority 500\r\nPackedFile Packages/*.package\r\n";
        fs::write(&cfg,original).unwrap();
        let backup=append_cfg_lines(&cfg,&["Priority 500".into(),"PackedFile Custom/*.package".into()]).unwrap();
        assert_eq!(fs::read_to_string(&backup).unwrap(),original);
        let updated=fs::read_to_string(&cfg).unwrap();
        assert!(updated.starts_with(original));
        assert!(updated.ends_with("Priority 500\r\nPackedFile Custom/*.package\r\n"));
        assert!(!updated.replace("\r\n","").contains('\n'));
        let _=fs::remove_dir_all(&root);
    }

    #[test]
    fn advanced_cfg_and_move_collision_are_refused(){
        let root=test_root("cfg-advanced");
        fs::create_dir_all(root.join("Custom")).unwrap();
        fs::write(root.join("Custom").join("a.package"),b"DBPF").unwrap();
        fs::write(root.join("Resource.cfg"),"Scan Custom\nPriority 500\nPackedFile Packages/*.package\n").unwrap();
        let error=add_resource_cfg_folder(root.to_string_lossy().to_string(),"Custom".into()).unwrap_err();
        assert!(error.contains("advanced"),"{error}");
        assert!(!root.join("Resource.cfg").exists()==false);

        fs::create_dir_all(root.join("Packages").join("Custom")).unwrap();
        fs::write(root.join("Packages").join("Custom").join("a.package"),b"other").unwrap();
        let (count,examples)=move_collisions(&root.join("Custom"),&root.join("Packages").join("Custom"));
        assert_eq!(count,1);assert_eq!(examples,vec!["a.package"]);
        let error=move_uncovered_folder(root.to_string_lossy().to_string(),"Custom".into()).unwrap_err();
        assert!(error.contains("collision"),"{error}");
        assert!(root.join("Custom").join("a.package").exists());
        let _=fs::remove_dir_all(&root);
    }

    #[test]
    fn move_merge_without_collision_keeps_both_sides(){
        let root=test_root("move-merge");
        fs::create_dir_all(root.join("Custom").join("Sub")).unwrap();
        fs::create_dir_all(root.join("Packages").join("Custom")).unwrap();
        fs::write(root.join("Custom").join("Sub").join("a.package"),b"a").unwrap();
        fs::write(root.join("Packages").join("Custom").join("b.package"),b"b").unwrap();
        let result=move_uncovered_folder(root.to_string_lossy().to_string(),"Custom".into()).unwrap();
        assert_eq!(result.package_count,1);
        assert!(root.join("Packages").join("Custom").join("Sub").join("a.package").exists());
        assert!(root.join("Packages").join("Custom").join("b.package").exists());
        assert!(!root.join("Custom").exists());
        let _=fs::remove_dir_all(&root);
    }

    #[cfg(unix)]
    #[test]
    fn symlink_empty_folder_target_is_refused(){
        let root=test_root("symlink");
        let real=root.join("RealEmpty");
        fs::create_dir_all(&real).unwrap();
        std::os::unix::fs::symlink(&real,root.join("LinkEmpty")).unwrap();
        let profile=OrganizationProfile::default();
        assert!(remove_empty_folder_at(&root,"LinkEmpty",&profile).is_err());
        assert!(real.exists());
        let _=fs::remove_dir_all(&root);
    }
}
