import Foundation

/// The few Firebase calls uploads need, reached at run time through the Objective-C names of the Firebase SDK that
/// React Native Firebase already links into the app. This pod links no Firebase of its own: under Swift Package
/// Manager a second framework linking FirebaseAuth makes Xcode move it into a shared framework, and React Native
/// Firebase's own Auth pod then fails to link (FIRApp undefined). Every call checks that its class and selector
/// exist, so a Firebase that changed its names makes uploads wait (counted as `sync.notReady`), never crash.
enum FirebaseBridge {
  private typealias AuthListener = @convention(block) (AnyObject?, AnyObject?) -> Void
  private typealias UpdateDone = @convention(block) (NSError?, AnyObject?) -> Void
  private typealias ReadDone = @convention(block) (NSError?, AnyObject?) -> Void

  /// The class object, which answers class methods such as `+[FIRAuth auth]`.
  private static func classNamed(_ name: String) -> AnyObject? {
    NSClassFromString(name).map { $0 as AnyObject }
  }

  /// A call to a method that returns an object (never use it for one that returns nothing).
  private static func call(_ target: AnyObject?, _ selector: String) -> NSObject? {
    guard let target, target.responds(to: NSSelectorFromString(selector)) else { return nil }
    return target.perform(NSSelectorFromString(selector))?.takeUnretainedValue() as? NSObject
  }

  /// FirebaseApp has been configured in this process (the app does it at launch).
  static var isConfigured: Bool {
    call(classNamed("FIRApp"), "defaultApp") != nil && auth != nil && database != nil
  }

  private static var auth: NSObject? { call(classNamed("FIRAuth"), "auth") }
  private static var database: NSObject? { call(classNamed("FIRDatabase"), "database") }

  /// The signed-in account's id, or nil.
  static var currentUid: String? {
    guard let user = auth?.value(forKey: "currentUser") as? NSObject else { return nil }
    return user.value(forKey: "uid") as? String
  }

  /// Calls [changed] with the account's id now and whenever someone signs in or out. True once registered.
  @discardableResult
  static func observeAccount(_ changed: @escaping (String?) -> Void) -> Bool {
    let selector = NSSelectorFromString("addAuthStateDidChangeListener:")
    guard let auth, auth.responds(to: selector) else { return false }
    let listener: AuthListener = { _, user in changed((user as? NSObject)?.value(forKey: "uid") as? String) }
    // The listener stays registered for the life of the process, so its handle isn't kept.
    _ = auth.perform(selector, with: listener as AnyObject)
    return true
  }

  /// Has the database try to connect now rather than after its own growing wait between tries (#1990): offline, then
  /// online again. Writes that wait stay queued. False when the database isn't reachable through the bridge.
  @discardableResult
  static func reconnectNow() -> Bool {
    guard let database, database.responds(to: NSSelectorFromString("goOffline")),
      database.responds(to: NSSelectorFromString("goOnline")) else { return false }
    _ = database.perform(NSSelectorFromString("goOffline"))
    _ = database.perform(NSSelectorFromString("goOnline"))
    return true
  }

  /// The database's "now" placeholder, so the server stamps the time.
  static var serverTimestamp: Any {
    if let placeholder = call(classNamed("FIRServerValue"), "timestamp") { return placeholder }
    return [".sv": "timestamp"]
  }

  /// One multi-path update at the database's root. [done] gets nil on success, or the database's error.
  /// False when the database isn't reachable through the bridge (nothing was sent).
  @discardableResult
  static func update(_ values: [String: Any], done: @escaping (NSError?) -> Void) -> Bool {
    let selector = NSSelectorFromString("updateChildValues:withCompletionBlock:")
    guard let root = call(database, "reference"), root.responds(to: selector) else { return false }
    let completion: UpdateDone = { error, _ in done(error) }
    _ = root.perform(selector, with: values as NSDictionary, with: completion as AnyObject)
    return true
  }

  /// One read of [path] from the server (`getDataWithCompletionBlock:`). [done] gets whether something is there, or
  /// the error when the server couldn't be reached. False when the database isn't reachable through the bridge.
  @discardableResult
  static func read(_ path: String, done: @escaping (Bool?, NSError?) -> Void) -> Bool {
    let childSelector = NSSelectorFromString("child:")
    let getSelector = NSSelectorFromString("getDataWithCompletionBlock:")
    guard let root = call(database, "reference"), root.responds(to: childSelector),
          let ref = root.perform(childSelector, with: path)?.takeUnretainedValue() as? NSObject,
          ref.responds(to: getSelector) else { return false }
    let completion: ReadDone = { error, snapshot in
      if let error { done(nil, error); return }
      done(((snapshot as? NSObject)?.value(forKey: "exists") as? Bool) ?? false, nil)
    }
    _ = ref.perform(getSelector, with: completion as AnyObject)
    return true
  }
}
