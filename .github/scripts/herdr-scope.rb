# Classify the entire change, including deletions and both sides of renames.
require 'json'
require 'open3'
require 'yaml'

def git(*args)
  output, status = Open3.capture2('git', *args)
  raise 'Cannot determine changed files' unless status.success?
  output
end

def native_steps(ref)
  jobs = YAML.safe_load(git('show', "#{ref}:.github/workflows/ci.yml"), aliases: true).fetch('jobs')
  [jobs.fetch('desktop'), jobs.fetch('desktop_mac', jobs.fetch('desktop'))].map { |job| job.fetch('steps') }
end

def shared_lock(ref)
  lock = JSON.parse(git('show', "#{ref}:package-lock.json"))
  lock.fetch('packages').delete_if { |key, _| key == 'packages/herdr-todu' || key.start_with?('packages/herdr-todu/node_modules/') }
  lock
end

def herdr_only?(base, head)
  return false if base.empty? || head.empty? || base.match?(/\A0+\z/)
  paths = git('diff', '--no-renames', '--name-only', '-z', base, head).split("\0")
  return false unless paths.any? { |p| p.start_with?('packages/herdr-todu/') }
  paths.all? do |p|
    case p
    when %r{\Apackages/herdr-todu/}, 'README.md', 'docs/CONTRIBUTING.md', '.github/scripts/herdr-scope.rb', '.github/scripts/check-herdr.sh', 'scripts/desktop-release.test.ts'
      true
    when '.github/workflows/ci.yml'
      # Routing-only changes do not change the native desktop build/test steps.
      native_steps(base) == native_steps(head)
    when 'package-lock.json'
      shared_lock(base) == shared_lock(head)
    else
      false
    end
  end
end

puts(herdr_only?(*ARGV) ? 'herdr' : 'full')
